//Clipboard manager
import { spawn } from 'node:child_process'

function runCommand(cmd , args){
    return new Promise((resolve , reject)=>{
        const executable = spawn(cmd , args)

        let err = ""
        let out = ""

        executable.stdout.on('data' , (data)=>{
            out += data
        })

        executable.stderr.on('data' , (data)=>{
            err += data
        })

        executable.on('error' , (e)=>{
            reject({error : e }) 
        })

        executable.on('close' , ()=>{
            resolve({output : out , error : err})
        })
    })
}

async function readClipboard(){
    try {
        const wl = await runCommand('wl-paste', [])
        if (!wl.error) return wl.output
    } catch (e) { /* fall through */ }

    try {
        const x = await runCommand('xclip', ['-selection', 'clipboard', '-o'])
        if (!x.error) return x.output
    } catch (e) { /* fall through */ }

    return { error: 'No clipboard tool found (need wl-paste or xclip)' }
}

async function writeClipboard(content){
    const candidates = [
        ['wl-copy', []],
        ['xclip', ['-selection', 'clipboard']]
    ]
    for (const [bin, args] of candidates) {
        try {
            const result = await new Promise((resolve) => {
                const p = spawn(bin, args)
                let err = ""
                p.stderr.on('data', (d) => { err += d })
                p.on('error', () => resolve({ error: `'${bin}' not found` }))
                p.on('close', () => resolve(err ? { error: err } : { written: true }))
                p.stdin.write(String(content))
                p.stdin.end()
            })
            if (!result.error) {
                return result
            }
        } catch (e) { /* try next */ }
    }
    return { error: 'No clipboard tool found (need wl-copy or xclip)' }
}

export async function tool(args = {}){
    const { action , content } = args

    if (!action) {
        return { status: 'error', message: 'No action provided' }
    }

    try {
        if (action === 'get') {
            const clip = await readClipboard()
            if (clip && clip.error) {
                return { status: 'error', message: clip.error }
            }
            return {
                status: 'success',
                actionExecuted: action,
                details: {
                    content: clip.trim()
                }
            }
        }

        if (action === 'set') {
            if (content === undefined) {
                return { status: 'error', message: 'content is required for set action' }
            }
            const result = await writeClipboard(content)
            if (result.error) {
                return { status: 'error', message: result.error }
            }
            return { status: 'success', actionExecuted: action, details: { written: true } }
        }

        return { status: 'error', message: `Unknown action: ${action}` }
    } catch (error) {
        return {
            status: 'error',
            details: error
        }
    }
}
