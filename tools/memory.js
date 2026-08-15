import fs from 'node:fs'
import path from 'node:path'
import { dir } from "../paths.js"

const MEMORY_FILE = dir("Memory", "memory.json")
const CATEGORIES = [
    "pinned",
    "current_goals",
    "completed_goals",
    "projects",
    "facts",
    "preferences",
    "notes"
]

function targetArray(memory, category){
    if(category === "current_goals") return memory.goals.current
    if(category === "completed_goals") return memory.goals.completed
    return memory[category]
}

function loadMemory(){
    const raw = fs.readFileSync(MEMORY_FILE , "utf-8")
    const parsed = JSON.parse(raw)
    if(!parsed.pinned || !parsed.goals?.current || !parsed.goals?.completed || !parsed.projects || !parsed.facts || !parsed.preferences || !parsed.notes){
        throw new Error("memory.json has an invalid schema")
    }
    return parsed
}

function formatEntry(entry, category){
    const created = entry.created ? ` (${entry.created.slice(0 , 10)})` : ""
    return `[${category}]${created} ${entry.text}`
}

function scoreEntry(entryText, category, query){
    const words = query.toLowerCase().match(/[a-z0-9]+/gi) || []
    const lower = entryText.toLowerCase()
    let score = 0
    for(const word of words){
        if(lower.includes(word)) score++
    }
    if(category === "current_goals" || category === "projects") score += 1
    if(category === "pinned") score += 5
    return score
}

function save(category, content){
    if(!CATEGORIES.includes(category)){
        return { status: 'error', message: `Unknown category: ${category}. Allowed: ${CATEGORIES.join(", ")}` }
    }
    if(!content){
        return { status: 'error', message: 'content is required for save action' }
    }
    const memory = loadMemory()
    targetArray(memory , category).push({ text: content, created: new Date().toISOString() })
    fs.writeFileSync(MEMORY_FILE , JSON.stringify(memory , null , 2))
    return { status: 'success', message: `Saved to ${category}` }
}

function findMatches(memory, category, query, content){
    const needle = (content || query || "").toLowerCase()
    if(!needle) return []
    return targetArray(memory , category)
        .map((e , idx) => ({ entry: e, idx }))
        .filter(o => o.entry.text.toLowerCase().includes(needle))
}

function update(category, content, query){
    if(!content){
        return { status: 'error', message: 'content is required for update action' }
    }
    if(!query){
        return { status: 'error', message: 'query is required for update action to locate the entry' }
    }
    const memory = loadMemory()
    const matches = findMatches(memory , category , query , "")
    if(matches.length === 0){
        return { status: 'error', message: `No entry matching '${query}' found in ${category}` }
    }
    const arr = targetArray(memory , category)
    arr[matches[0].idx].text = content
    arr[matches[0].idx].updated = new Date().toISOString()
    fs.writeFileSync(MEMORY_FILE , JSON.stringify(memory , null , 2))
    return { status: 'success', message: `Updated entry in ${category}: '${query}' -> '${content}'` }
}

function del(category, content, query){
    const memory = loadMemory()
    const matches = findMatches(memory , category , query , content)
    if(matches.length === 0){
        return { status: 'error', message: `No entry matching '${content || query}' found in ${category}` }
    }
    const arr = targetArray(memory , category)
    for(const m of matches.sort((a , b) => b.idx - a.idx)){
        arr.splice(m.idx , 1)
    }
    fs.writeFileSync(MEMORY_FILE , JSON.stringify(memory , null , 2))
    return { status: 'success', message: `Deleted ${matches.length} entr${matches.length === 1 ? "y" : "ies"} from ${category}` }
}

function recall(query, category, limit){
    const memory = loadMemory()
    const max = Math.max(1 , Math.min(limit || 5 , 15))
    const results = []
    for(const cat of CATEGORIES){
        if(category && cat !== category) continue
        for(const entry of targetArray(memory , cat)){
            const score = query ? scoreEntry(entry.text , cat , query) : 1
            if(score > 0) results.push({ ...entry, category: cat, score })
        }
    }
    results.sort((a , b) => b.score - a.score || (a.created < b.created ? 1 : -1))
    const top = results.slice(0 , max)
    return {
        status: 'success',
        activeContext: [
            ...targetArray(memory , "pinned"),
            ...targetArray(memory , "current_goals"),
            ...targetArray(memory , "projects")
        ].map(e => `- ${e.text}`),
        results: top.map(e => formatEntry(e , e.category))
    }
}

function list(category, limit){
    const memory = loadMemory()
    const max = Math.max(1 , Math.min(limit || 10 , 20))
    const cats = category ? (CATEGORIES.includes(category) ? [category] : []) : CATEGORIES
    if(category && cats.length === 0){
        return { status: 'error', message: `Unknown category: ${category}. Allowed: ${CATEGORIES.join(", ")}` }
    }
    const results = []
    for(const cat of cats){
        const entries = [...targetArray(memory , cat)].reverse().slice(0 , max)
        results.push(...entries.map(e => formatEntry(e , cat)))
    }
    return { status: 'success', results: results }
}

function promote(category, query, content){
    if(category === "notes"){
        return { status: 'error', message: "Cannot promote into 'notes'. Promote into facts, preferences, or another structured category" }
    }
    if(!CATEGORIES.includes(category)){
        return { status: 'error', message: `Unknown category: ${category}. Allowed: ${CATEGORIES.join(", ")}` }
    }
    const memory = loadMemory()
    const matches = findMatches(memory , "notes" , query , content)
    if(matches.length === 0){
        return { status: 'error', message: `No note matching '${content || query}' found in notes` }
    }
    const notes = targetArray(memory , "notes")
    const target = targetArray(memory , category)
    for(const m of matches.sort((a , b) => b.idx - a.idx)){
        target.push({ text: m.entry.text , created: m.entry.created || new Date().toISOString() , promoted: new Date().toISOString() })
        notes.splice(m.idx , 1)
    }
    fs.writeFileSync(MEMORY_FILE , JSON.stringify(memory , null , 2))
    return { status: 'success', message: `Promoted ${matches.length} note${matches.length === 1 ? "" : "s"} to ${category}` }
}

export async function tool(args = {}){
    const { action , category , content , query , limit } = args

    if(!action){
        return { status: 'error', message: 'No action provided. Use save, recall, list, update, delete, or promote' }
    }

    try {
        if(action === "save") return save(category , content)
        if(action === "recall") return recall(query , category , limit)
        if(action === "list") return list(category , limit)
        if(action === "update") return update(category , content , query)
        if(action === "delete") return del(category , content , query)
        if(action === "promote") return promote(category , query , content)
        return { status: 'error', message: `Unknown action: ${action}. Use save, recall, list, update, delete, or promote` }
    } catch (error) {
        return { status: 'error', message: String(error) }
    }
}