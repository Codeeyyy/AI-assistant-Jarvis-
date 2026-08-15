// Internal helper (not registered as a tool): screenshot capture via KDE Spectacle
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export async function capture({ target = "window" , path : outputPath = null } = {}){
    const shotDir = path.join(os.tmpdir() , "jarvis_vlm")
    fs.mkdirSync(shotDir , { recursive: true })
    const shotPath = outputPath || path.join(shotDir , `shot_${Date.now()}.png`)
    const arg = target === "full" ? "-f" : "-a"

    const result = await new Promise((resolve) => {
        const child = spawn('spectacle' , ['-b' , '-n' , arg , '-o' , shotPath] , { stdio: ['ignore' , 'pipe' , 'pipe'] })
        let err = ""
        child.stderr.on('data' , (d)=>{ err += d })
        child.on('error' , (e)=>resolve({ error: e.message }))
        child.on('close' , ()=>{ resolve({ err }) })
    })

    if(result.error){
        return { status: 'error' , message: `Screen capture failed: ${result.error}. Is spectacle installed?` }
    }
    if(!fs.existsSync(shotPath) || fs.statSync(shotPath).size === 0){
        return { status: 'error' , message: `Screen capture produced no image${result.err ? ` (${result.err.trim()})` : ""}` }
    }
    return { status: 'success' , path: shotPath }
}