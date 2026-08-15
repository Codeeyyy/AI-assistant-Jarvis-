// Active window detection: KWin/Plasma (queryWindowInfo) -> X11 (xprop) fallback
import { spawn } from 'node:child_process'

function runCommand(cmd , args , timeoutMs = 2500){
    return new Promise((resolve) => {
        const child = spawn(cmd , args , { stdio: ['ignore' , 'pipe' , 'pipe'] })
        let out = ""
        let err = ""
        const timer = setTimeout(() => child.kill('SIGKILL') , timeoutMs)
        child.stdout.on('data' , (d)=>{ out += d })
        child.stderr.on('data' , (d)=>{ err += d })
        child.on('error' , ()=>{ clearTimeout(timer); resolve({ error: true }) })
        child.on('close' , ()=>{ clearTimeout(timer); resolve({ out , err }) })
    })
}

function parseKeyValue(text){
    const map = {}
    for(const line of text.split('\n')){
        const i = line.indexOf(':')
        if(i < 0) continue
        const key = line.slice(0 , i).trim()
        const value = line.slice(i + 1).trim()
        if(key) map[key] = value
    }
    return map
}

async function kwinActive(){
    const res = await runCommand('qdbus6' , ['org.kde.KWin' , '/KWin' , 'org.kde.KWin.queryWindowInfo'])
    if(res.error || !res.out.trim()) return null
    const info = parseKeyValue(res.out)
    if(!info.caption && !info.resourceClass) return null
    return {
        app: info.resourceClass || info.resourceName || 'unknown',
        title: info.caption || '',
        pid: info.pid || '',
        desktopFile: info.desktopFile || ''
    }
}

async function x11Active(){
    const root = await runCommand('xprop' , ['-root' , '_NET_ACTIVE_WINDOW'])
    if(root.error) return null
    const m = root.out.match(/0x[0-9a-f]+/i)
    if(!m) return null
    const wid = m[0]
    const name = await runCommand('xprop' , ['-id' , wid , 'WM_NAME'])
    const cls = await runCommand('xprop' , ['-id' , wid , 'WM_CLASS'])
    const title = (name.out.match(/"([^"]*)"/) || [])[1] || ''
    const classMatch = cls.out.match(/"([^"]*)"/g)
    const app = classMatch && classMatch[1] ? classMatch[1].replace(/"/g , '') : 'unknown'
    return { app , title , windowId: wid }
}

export async function tool(args = {}){
    const win = (await kwinActive()) || (await x11Active())
    if(!win) return { status: 'error' , message: 'Could not determine the active window.' }
    return { status: 'success' , source: win.windowId ? 'x11' : 'kwin' , ...win }
}

export async function getSituation(){
    const win = (await kwinActive()) || (await x11Active())
    if(!win) return ""
    return [win.app , win.title].filter(Boolean).join(' • ').slice(0 , 160)
}