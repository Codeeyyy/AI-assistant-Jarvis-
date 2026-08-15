// Read selected/copied text (Wayland primary selection -> clipboard fallback)
import { spawn } from 'node:child_process'

function runCommand(cmd , args , timeoutMs = 3000){
    return new Promise((resolve , reject)=>{
        const executable = spawn(cmd , args)
        let err = ""
        let out = ""
        const timer = setTimeout(() => executable.kill(), timeoutMs)
        executable.stdout.on('data' , (data)=>{ out += data })
        executable.stderr.on('data' , (data)=>{ err += data })
        executable.on('error' , (e)=>{ clearTimeout(timer); reject({ error : e }) })
        executable.on('close' , ()=>{ clearTimeout(timer); resolve({ output : out , error : err }) })
    })
}

export async function tool(args = {}){
    // 1) Primary selection = text currently highlighted on screen (no copy needed)
    try {
        const primary = await runCommand('wl-paste', ['--primary', '--no-newline'])
        if (primary && !primary.error && primary.output.trim()){
            return { status: 'success', source: 'primary_selection', text: primary.output.trim() }
        }
    } catch (e) { /* fall through */ }

    // 2) Fallback: normal clipboard
    try {
        const clip = await runCommand('wl-paste', ['--no-newline'])
        if (clip && !clip.error && clip.output.trim()){
            return { status: 'success', source: 'clipboard', text: clip.output.trim() }
        }
    } catch (e) { /* fall through */ }

    return { status: 'error', message: 'No text is selected and the clipboard is empty.' }
}
