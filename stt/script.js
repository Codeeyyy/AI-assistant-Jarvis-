
import fs, { readFileSync } from 'fs'
import { spawn } from 'child_process'
import { dir } from '../paths.js'



export async function stt(){
  
    try {
        const res = await fetch(process.env.STT_URL || "http://127.0.0.1:8001/record", {
            method : "POST" ,
        })
        
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let result = { text: "", emotion: "NEUTRAL" }
        
        while (true) {
            const { done, value } = await reader.read()
            if (done) break
            
            const text = decoder.decode(value)
            const lines = text.split('\n')
            let event = ""
            
            for (const line of lines) {
                if (line.startsWith('event: ')) {
                    event = line.slice(7)
                } else if (line.startsWith('data: ')) {
                    const data = JSON.parse(line.slice(6))
                    if (event === 'partial') {
                        result.text = data.text
                    } else if (event === 'final') {
                        result.text = data.text
                        result.emotion = data.emotion
                    }
                }
            }
        }
        
        return result
    } catch (error) {
        return null
    }

}
