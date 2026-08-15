import fs, { readFileSync } from 'fs'
import { spawn } from 'child_process'
import { dir } from '../paths.js'

    async function wakeSound(type = "start"){
    return new Promise((resolve , reject) => {

        try {
            
            let file = dir("sounds", "beep-start.wav")

            if(type == "stop"){
                file = dir("sounds", "beep-stop.wav")
            }
            
            const recorder = spawn("play" , [file])
            
            

            recorder.on('close' , (code)=>{
                if(code === 0 || code === 2 ){
                    resolve(true)
                }else{
                    reject(false)
                }
            })
        } catch (error) {
            reject(false)
        }
    })
    }


async function record(){
    return new Promise((resolve , reject) => {
        try {
            const outFile = dir("stt", "tmp", "1.wav")
            const recorder = spawn("rec" , [
                '-r', '16000',    
                '-c', '1',         
                '-b', '16',        
                outFile,
                'trim', '0.15', '30',
                'silence', '1', '0.1', '-40d', '1', '1.2', '-36d' 
            ])
            
            recorder.on('spawn' , () => { wakeSound("start") })

            recorder.on('close' , (code)=>{
                wakeSound("stop")
                if(code === 0 || code === 2 ){
                    resolve(true)
                }else{
                    reject(false)
                }
            })
        } catch (error) {
            reject(false)
        }
    })
}

export async function stt(){

    const recording = await record()

    if(!recording){
        return
    }

    try {
        const file = fs.readFileSync(dir("stt", "tmp", "1.wav"))
        const res = await fetch(process.env.STT_URL || "http://127.0.0.1:8001/transcribe", {
            method : "POST",
            headers : {
                'Content-Type' : "audio/wav"
            },
            body : file
        })
        
        const content = await res.json()
        fs.unlinkSync(dir("stt", "tmp", "1.wav"))
        return content
    } catch (error) {
        return null
    }

}

        