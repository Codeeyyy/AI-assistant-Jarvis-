import fs, { readFileSync } from 'fs'
import { spawn } from 'child_process'
import { dir } from '../paths.js'



export async function stt(){
  
    try {
        const res = await fetch(process.env.STT_URL || "http://127.0.0.1:8001/record", {
            method : "POST" ,
        })
        
        const content = await res.json()
        return content
    } catch (error) {
        return null
    }

}
