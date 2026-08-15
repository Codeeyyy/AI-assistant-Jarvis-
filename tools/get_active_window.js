// Active window detection, desktop-agnostic:
//   KDE/KWin (qdbus) -> Sway (swaymsg) -> Hyprland (hyprctl) ->
//   generic X11 (xprop) -> null (graceful "unknown")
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

// --- KDE / KWin (works on X11 and Wayland Plasma) -------------------------
async function kwinActive(){
    for(const bin of ['qdbus6' , 'qdbus']){
        const res = await runCommand(bin , ['org.kde.KWin' , '/KWin' , 'org.kde.KWin.queryWindowInfo'])
        if(res.error || !res.out.trim()) continue
        const info = parseKeyValue(res.out)
        if(!info.caption && !info.resourceClass) return null
        return {
            app: info.resourceClass || info.resourceName || 'unknown',
            title: info.caption || '',
            pid: info.pid || '',
            desktopFile: info.desktopFile || ''
        }
    }
    return null
}

// --- Sway (wlroots) -------------------------------------------------------
async function swayActive(){
    const res = await runCommand('swaymsg' , ['-t' , 'get_tree'])
    if(res.error || !res.out.trim()) return null
    try {
        const tree = JSON.parse(res.out)
        const focused = findFocused(tree)
        if(!focused) return null
        return {
            app: focused.app_id || focused.window_properties?.class || focused.name || 'unknown',
            title: focused.name || '',
            pid: focused.pid || '',
            desktopFile: ''
        }
    } catch (e) {
        return null
    }
}

function findFocused(node){
    if(!node) return null
    if(node.focused) return node
    for(const child of (node.nodes || [])){
        const hit = findFocused(child)
        if(hit) return hit
    }
    return null
}

// --- Hyprland ---------------------------------------------------------------
async function hyprlandActive(){
    const res = await runCommand('hyprctl' , ['activewindow' , '-j'])
    if(res.error || !res.out.trim()) return null
    try {
        const w = JSON.parse(res.out)
        if(!w || !w.class) return null
        return {
            app: w.class || 'unknown',
            title: w.title || '',
            pid: w.pid || '',
            desktopFile: ''
        }
    } catch (e) {
        return null
    }
}

// --- Generic X11 (any window manager) --------------------------------------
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

// Try backends in order; return the first that yields a window.
// Returns null on any DE/WM without a supported backend (callers degrade
// gracefully to "unknown").
async function detectActiveWindow(){
    const backends = [kwinActive , swayActive , hyprlandActive , x11Active]
    for(const backend of backends){
        try {
            const win = await backend()
            if(win) return { win , source: backend.name.replace('Active' , '').toLowerCase() }
        } catch (e) {
            // backend not available on this system — try the next
        }
    }
    return null
}

export async function tool(args = {}){
    const detected = await detectActiveWindow()
    if(!detected) return { status: 'error' , message: 'Could not determine the active window.' }
    return { status: 'success' , source: detected.source , ...detected.win }
}

export async function getSituation(){
    const detected = await detectActiveWindow()
    if(!detected) return ""
    return [detected.win.app , detected.win.title].filter(Boolean).join(' • ').slice(0 , 160)
}