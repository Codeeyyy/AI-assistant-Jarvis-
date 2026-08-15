import fs from "fs"
import { spawn } from "child_process"
import { resolve } from "dns"
import { rejects } from "assert"
import { dir } from "../paths.js"

let totalVoiceFiles = 0
let isPlaying = false
let files = []

function helperPlay(file){
    return new Promise((resolve , reject)=>{
        const player = spawn('play' , [file])
            player.stderr.on('error' , (err) =>{
                console.error(err)
            })

            player.on('close' , (code)=>{
                if (code === 0 ) resolve();
                else reject(`Exited with the code ${code}`)
        })
    })
}

async function play(){
    let index = 0
    if(files[0]){
        isPlaying = true
        while(files.length > 0){
            try {
                await helperPlay(files[0]);
                fs.unlinkSync(files[0]);
                files.shift();
            } catch (error) {
                console.error(error)
            }
            
        }   
        isPlaying = false
    }

}

export async function tts(text) {
    try {
       
        const res = await fetch(process.env.TTS_URL || 'http://127.0.0.1:8000/tts', {
            method : "POST" ,
            headers : {
                'Content-Type': "application/json"
            },
            body : JSON.stringify({text : text})
        }) 
        const buffer = await res.arrayBuffer()
        totalVoiceFiles += 1
        const voicePath = dir("tts", "tmp", `voice${totalVoiceFiles}.wav`)
        files.push(voicePath)
        fs.writeFileSync(voicePath , Buffer.from(buffer))
        if(!isPlaying){
            await play()
        }

    } catch (error) {
        return null
    }

  
}

