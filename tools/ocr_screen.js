// Read text from a screenshot with local tesseract OCR (free, private)
import { spawn } from 'node:child_process'
import { capture } from './_capture.js'

function runTesseract(path, timeoutMs = 30000){
    return new Promise((resolve) => {
        const child = spawn('tesseract' , [path , 'stdout' , '-l' , 'eng'] , { stdio: ['ignore' , 'pipe' , 'pipe'] })
        let out = ""
        let err = ""
        const timer = setTimeout(() => child.kill('SIGKILL') , timeoutMs)
        child.stdout.on('data' , (d)=>{ out += d })
        child.stderr.on('data' , (d)=>{ err += d })
        child.on('error' , (e)=>{ clearTimeout(timer); resolve({ error: e.message }) })
        child.on('close' , ()=>{ clearTimeout(timer); resolve({ out , err }) })
    })
}

export async function tool(args = {}){
    const { path , target } = args

    let shotPath = path
    if(!shotPath){
        const shot = await capture({ target })
        if(shot.status !== 'success') return shot
        shotPath = shot.path
    }

    const result = await runTesseract(shotPath)
    if(result.error){
        return { status: 'error' , message: `OCR failed: ${result.error}. Is tesseract installed?` }
    }
    const text = result.out.trim()
    if(!text){
        return { status: 'failed' , message: 'OCR found no readable text in the image.' }
    }
    return { status: 'success' , text }
}