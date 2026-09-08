import 'dotenv/config';
import {stt} from '../stt/script.js';
import {tts} from '../tts/script.js';
import readline from 'node:readline/promises'
import { stdout as output , stdin as input } from 'node:process';
import { toolsSchema } from "../tools/tools.js";
import fs from 'fs'
import http from 'node:http'
import { pathToFileURL } from 'node:url'
import { cleanText } from './cleantext.js';
import { getSituation } from "../tools/get_active_window.js";
import { dir } from "../paths.js";
import { kill } from '../tts/script.js';
import { reset } from '../tts/script.js';

const PORT = Number(process.env.WAKE_PORT || 8765)
const BIRTHDATE = process.env.JARVIS_BIRTHDATE || "August 6, 2026"
const MAX_HISTORY = Number(process.env.MAX_HISTORY || 30)
const LLM_MODEL = process.env.LLM_MODEL || "deepseek/deepseek-v4-flash-0731"
const OPENROUTER_URL = process.env.OPENROUTER_API_URL || "https://openrouter.ai/api/v1/chat/completions"
const INCLUDE_REASONING = String(process.env.LLM_INCLUDE_REASONING || "false").toLowerCase() === "true"
let response1 = null
const chatMemory = fs.existsSync("./llm/chatMemory.json") ? "./llm/chatMemory.json" : null;
let controller = null
let partialResponse = ""
let isSpeaking = false
// ===== DEBUG BLOCK (remove after testing) =====
const DEBUG_LOG = dir("llm", "debug_llm.log")
const dbg = (...parts) => {
    try { fs.appendFileSync(DEBUG_LOG, `[${new Date().toISOString()}] ${parts.join(" ")}\n`) } catch {}
}
dbg("== session start ==")
dbg("ENV", "DISPLAY=", process.env.DISPLAY ?? "", "WAYLAND=", process.env.WAYLAND_DISPLAY ?? "", "DBUS=", !!process.env.DBUS_SESSION_BUS_ADDRESS, "XDG_SESSION=", process.env.XDG_SESSION_TYPE ?? "")
// ===== /DEBUG BLOCK =====

let isResponding = false;
let interruptStarted = false;
let turnsSincePersona = 0;
let sysInstruction = "";
if(fs.existsSync(dir("sysInstruction.txt"))){
    sysInstruction = fs.readFileSync(dir("sysInstruction.txt") , "utf-8")
}

const today = () => new Date().toLocaleDateString("en-GB", {
    weekday: "long", year: "numeric", month: "long", day: "numeric"
});

const buildMemoryContext = (prompt) => {
    try {
        const memoryPath = dir("Memory", "memory.json")
        if(!fs.existsSync(memoryPath)) return "";
        const parsed = JSON.parse(fs.readFileSync(memoryPath , "utf-8"));
        const lines = [];
        const push = (label , list , limit) => {
            const items = [...list].reverse().slice(0 , limit);
            if(items.length){
                lines.push(label);
                items.forEach(i => {
                    lines.push(`- ${i.text}` + (i.created ? ` (${i.created.slice(0 , 10)})` : ""));
                });
            }
        };
        push("PINNED:" , parsed.pinned || [] , Infinity);
        push("ACTIVE GOALS:" , parsed.goals?.current || [] , 6);
        push("PROJECTS:" , parsed.projects || [] , 6);
        push("PREFERENCES:" , parsed.preferences || [] , 12);
        push("FACTS:" , parsed.facts || [] , 15);
        if(prompt){
            const words = prompt.toLowerCase().match(/[a-z0-9]+/g) || [];
            const hits = (parsed.notes || []).filter(n => {
                const text = n.text.toLowerCase();
                return words.some(w => text.includes(w));
            });
            push("RELATED NOTES:" , hits , 3);
        }
        return lines.join("\n").slice(0 , 3000);
    } catch (error) {
        return "";
    }
};

const systemMessage = (prompt, situationalContext = "") => {
    const memoryContext = buildMemoryContext(prompt);
    return {
        role: "system",
        content: `${sysInstruction}\n\nDYNAMIC CONTEXT: Today is ${today()}. You came online on ${BIRTHDATE}. You cannot remember anything from before ${BIRTHDATE}.` + (memoryContext ? `\n\nLONG-TERM MEMORY:\n${memoryContext}` : "") + (situationalContext ? `\n\nSITUATIONAL CONTEXT: Active window: ${situationalContext}` : "")
    };
};

let sysPrmt = systemMessage()

const trimHistory = () => {
    const userIdx = [];
    conversationHistory.forEach((m , i) => {
        if(m.role === "user") userIdx.push(i);
    });
    if(userIdx.length <= MAX_HISTORY) return;
    const start = userIdx[userIdx.length - MAX_HISTORY];
    conversationHistory.splice(1 , start - 1);
};
let conversationHistory
try {
    conversationHistory = chatMemory ? JSON.parse(fs.readFileSync(chatMemory)) : [];
}catch(err){
    conversationHistory = []
}

const tools = async (tool , id , args) =>{
    const toolPath = dir("tools", `${tool}.js`)
    if(fs.existsSync(toolPath)){
        const module = await import(pathToFileURL(toolPath).href);
        const response = await module.tool(args)
        return {
            role: "tool",
            tool_call_id: id,
            content: JSON.stringify({ response })
            }
    }
}

//Chat function

const chat = async (PROMPT , tc = null) => {
    let prompt = PROMPT
    // First API call
    if(tc){
        conversationHistory.push(...tc)
        if(chatMemory){
            fs.writeFileSync(chatMemory , JSON.stringify(conversationHistory))
        }
    }else{
        const d = new Date();
        prompt += "  Time and date of the prompt  " + d.toDateString() + " " + d.toLocaleTimeString();
        conversationHistory.push({role: "user", content: prompt})
        turnsSincePersona++
        const situationalContext = await getSituation()
        dbg("TURN start", "prompt=", JSON.stringify(PROMPT.slice(0, 240)), "sit=", JSON.stringify(situationalContext))
        dbg("REQ", "model=", LLM_MODEL, "includeReasoning=", INCLUDE_REASONING, "historyLen=", conversationHistory.length)
        sysPrmt = systemMessage(PROMPT, situationalContext)
        if(chatMemory){
            fs.writeFileSync(chatMemory , JSON.stringify(conversationHistory))
        }
        trimHistory()
    }

    controller = new AbortController()
    
    try {
    response1 = await fetch(OPENROUTER_URL, {
        method: "POST",
        headers: {
            "Authorization": `Bearer ${process.env.OPEN_ROUTER_API_KEY}`,
            "Content-Type": "application/json"
        },
        signal: controller.signal,
        body: JSON.stringify({
          "model": LLM_MODEL,
          "messages": [sysPrmt , ...conversationHistory],
          "tools": toolsSchema(),
          "tool_choice": "auto",
          "max_tokens": 32768,
          "reasoning": { "max_tokens": 16384, "exclude": !INCLUDE_REASONING},
          stream: true,
        })
    })
    partialResponse = ""
    reset()
      const reader = response1.body.pipeThrough(new TextDecoderStream()).getReader();
      let accString = "";
      let accResponse = ""
      let calledTools = []
      while(true){
        if (!response1) break;
          const {value , done} = await reader.read()
  
        if (done) {
            controller = null
            response1 = null
          if (accString.trim() != ""){
              if(!interruptStarted){
                interruptStarted = true
                fetch("http://127.0.0.1:8001/interrupt/start", { method: "POST" }).catch(()=>{})
              }
              tts(cleanText(accString))
          }
          dbg("TURN end", "contentLen=", accResponse.length, "tools=", JSON.stringify(calledTools.map(t => t.name)), "content=", JSON.stringify(accResponse.slice(0, 200)))
          const batch = []
              if (calledTools[0]) {
                  conversationHistory.push({
                      role: "assistant",
                      content: accResponse,
                      tool_calls:  calledTools.map(tool => ({
                          id: tool.id,
                          type: "function",
                          function: {
                              name: tool.name,
                              arguments: tool.arguments || ""
                          }
                      }))
                  });
                  fs.writeFileSync(chatMemory , JSON.stringify(conversationHistory))
                  for await (const tool of calledTools) {
                    try {
                      const finalArgsObj = tool.arguments ? JSON.parse(tool.arguments) : {};
                      const toolResponse = await tools(tool.name , tool.id , finalArgsObj)
                      if(toolResponse){
                          batch.push(toolResponse)
                      }
                    } catch (e) {
                      batch.push({
                        role: "tool",
                        tool_call_id: tool.id,
                        content: JSON.stringify({
                            status: "error",
                            error: "Your tool arguments were malformed or truncated. Retry with valid, complete JSON arguments and do not include more than 15k tokens."
                        })
                      })
                    }
                    
                  }
  
                  await chat("" , batch)
  
              }else{
                  if (accResponse.trim() !== "") {
                      conversationHistory.push({role: "assistant", content: accResponse})
                      fs.writeFileSync(chatMemory , JSON.stringify(conversationHistory))
                  }
              }
              return;
          };
  
          if (!value){
              continue;
          };
  
          const lines = value.split("\n");
  
          for(const line of lines){
  
              if(!line || !response1){
                  continue;
              };
  
              const cleanStr = line.replace("data:" , "");
  
              if (cleanStr.trim().startsWith(":") || cleanStr.trim() == '[DONE]') {
                  continue;
              };
  
  
              const parsedBody = JSON.parse(cleanStr);
  
              if( parsedBody?.choices[0]?.finish_reason && parsedBody.choices[0].finish_reason == "stop"){
                  process.stdout.write("\n");
                  continue;
              };      
  
              const content = parsedBody?.choices[0]?.delta?.content
              dbg("STREAM", "content=", JSON.stringify(content ?? "").slice(0, 200), "reasoning=", JSON.stringify(parsedBody?.choices?.[0]?.delta?.reasoning ?? "").slice(0, 200), "tool=", JSON.stringify(parsedBody?.choices?.[0]?.delta?.tool_calls?.[0]?.function?.name ?? ""), "finish=", String(parsedBody?.choices?.[0]?.finish_reason ?? ""))
  
              if(!content && parsedBody.choices[0]?.delta?.tool_calls){
                  const toolCalls  = parsedBody.choices[0].delta.tool_calls[0]
                  const idx = toolCalls.index
                  if(calledTools[idx]?.name){
                      calledTools[idx].arguments += toolCalls.function.arguments
                  }else{
                      calledTools[idx] = {name : toolCalls.function.name , arguments : toolCalls.function.arguments || "" , id : toolCalls.id }
                  }
                  continue;
              }
  
              accString += content  || ""
              accResponse += content || ""
              partialResponse += content || ""
              const sentenceEndRegex = /((?<!\b(?:Dr|Mr|Mrs|Ms|Prof|Sr|Jr|vs|etc|e\.g|i\.e|[A-Z]))(?<!\d)[!?]|(?<!\b(?:Dr|Mr|Mrs|Ms|Prof|Sr|Jr|vs|etc|e\.g|i\.e|[A-Z]))\.(?!\d))/i;
  
              if (sentenceEndRegex.test(accString)){
                  let updString = accString.split(sentenceEndRegex)
                  if(!interruptStarted){
                    interruptStarted = true
                    fetch("http://127.0.0.1:8001/interrupt/start", { method: "POST" }).catch(()=>{})
                  }
                  tts(cleanText(updString[0] + updString[1] || " "));
                  accString = updString[2] || ""
              };
              if(content){
                  process.stdout.write(content);
              }
          }
  
      };
    } catch (error) {
      return
    }

};

async function handelWake() {
  try {
      if(!isResponding && !isSpeaking){
          isResponding = true 
          isSpeaking = true
          console.log("Speak")
          const recordedVoice = await stt()
          if(recordedVoice?.text){
            await chat(recordedVoice.text);
            interruptStarted = false
            fetch("http://127.0.0.1:8001/interrupt/stop", { method: "POST" }).catch(()=>{})
            isSpeaking = false
            isResponding = false
            return;
          } else {
            isSpeaking =false
            isResponding = false
            return
          }


      }
  } catch (error) {
      isResponding = false
}
return;
}

async function handelStop() {
  try {
    if (response1) response1 = null;
    isResponding = false
    interruptStarted = false
    fetch("http://127.0.0.1:8001/interrupt/stop", { method: "POST" }).catch(()=>{})
    let line = kill()
    if (partialResponse) conversationHistory.push({ role: "assistant", content: partialResponse })
    fs.writeFileSync(chatMemory, JSON.stringify(conversationHistory))
    if (controller) controller.abort()
    controller = null
    if (line && conversationHistory[0]) {
      for (let i = conversationHistory.length - 1; i >= 0; i--){
        let splittedText = conversationHistory[i].content.split(line)
        if (conversationHistory[i].role == "assistant" && typeof conversationHistory[i].content == "string" && conversationHistory[i].content.includes(line)) {
          conversationHistory[i].content = `${splittedText[0]} ${line} => User canceled the response`
          fs.writeFileSync(chatMemory, JSON.stringify(conversationHistory))
          break;
        }
      }
    }
  } catch (error) {

  }
}

const rl = readline.createInterface({input , output})


const server = http.createServer(async (req , res) => {
  if(req.method == "POST" && req.url == "/wake"){
      res.writeHead(200 , {"Content-Type" : "application/json"})
      res.end(JSON.stringify({status : "success"}))
      handelWake()
  } else if (req.method == "POST" && req.url == "/stop") {
    res.writeHead(200 , {"Content-Type" : "application/json"})
    res.end(JSON.stringify({ status: "success" }))
    handelStop()
  }
  return;
})

server.listen(PORT , ()=>{})

while(true){
    if(isResponding){
        continue
    }
    let pmt = await rl.question("Me :) >")

    if(pmt.trim() == "@exit"){
        rl.close
        break
    }

    if(pmt.trim() == "@v"){
        process.stdout.write("Speak -_- > ")

        const recordedVoice = await stt()
        if(recordedVoice?.text){
            pmt = recordedVoice.text
        }
    }

    process.stdout.write("Jarvis  ;) > ")
    isResponding = true
    const ModelResponse = await chat(pmt);
    isResponding = false

}
