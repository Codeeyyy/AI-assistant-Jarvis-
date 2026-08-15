// Deep image understanding via the vlm vision model (sends image to a vision API)
import { vision } from "../vlm/script.js"
import { capture } from './_capture.js'
import fs from 'node:fs'

const DEFAULT_PROMPT = "Inspect this screen in detail. If it is a web page, web app, or software interface being tested, point out any errors, broken UI, or problems you see."

export async function tool(args = {}){
    const { path , target , prompt } = args

    let shotPath = path
    if(!shotPath){
        const shot = await capture({ target })
        if(shot.status !== 'success') return shot
        shotPath = shot.path
    }

    const result = await vision(shotPath , prompt || DEFAULT_PROMPT)
    if(result.status !== 'success'){
        return { status: 'failed' , message: result.error || 'Vision model failed to understand the image.' }
    }
    return { status: 'success' , description: result.content }
}
