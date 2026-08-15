// Perimeter guard — the tools Jarvis keeps over the lab:
//  - get_status : is the session locked / active?
//  - lock       : slam the visor shut (lock the screen)
//  - inhibit    : keep the box awake for a long job (renders, installs, downloads)
//  - uninhibit  : release an earlier keep-awake hold
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { dir } from '../paths.js'

const STATE_FILE = dir('tools', '.screen_guard_state.json')
const SCREENSAVER = 'org.kde.screensaver'
const SAFE_DEFAULT_SECONDS = 3600

function runCommand(cmd , args){
    return new Promise((resolve) => {
        const p = spawn(cmd , args)
        let out = ""
        let err = ""
        p.stdout.on('data' , (d) => { out += d })
        p.stderr.on('data' , (d) => { err += d })
        p.on('error' , () => resolve({ error: `'${cmd}' is not available` }))
        p.on('close' , (code) => resolve({ output: out , error: code === 0 ? "" : err.trim() }))
    })
}

async function graphicalSession(){
    const res = await runCommand('loginctl' , ['list-sessions' , '--no-legend'])
    if(res.error) return null
    const lines = res.output.trim().split('\n').filter(l => l.trim())
    for(const line of lines){
        const part = line.trim().split(/\s+/)
        const id = part[0]
        if(!id) continue
        const show = await runCommand('loginctl' , ['show-session' , id , '-p' , 'Type' , '-p' , 'Active'])
        if(!show.error && /Type=(wayland|x11|mir)/i.test(show.output) && /Active=yes/i.test(show.output)){
            return id
        }
    }
    return lines[0] ? lines[0].trim().split(/\s+/)[0] : null
}

async function isLocked(){
    // KDE screensaver has an authoritative GetActive
    for(const bin of ['qdbus6' , 'qdbus']){
        const res = await runCommand(bin , [SCREENSAVER , '/ScreenSaver' , 'org.freedesktop.ScreenSaver.GetActive'])
        if(!res.error){
            return { locked: /true/i.test((res.output || '').trim()) , source: `kde (${bin})` }
        }
    }
    // Fallback: loginctl LockedHint on the graphical session
    const session = await graphicalSession()
    if(session){
        const show = await runCommand('loginctl' , ['show-session' , session , '-p' , 'LockedHint'])
        if(!show.error){
            return { locked: /LockedHint=yes/i.test(show.output) , source: 'loginctl' }
        }
    }
    return { locked: null , source: 'unknown' }
}

export async function tool(args = {}){
    const { action , reason , seconds , what } = args || {}

    // ---- status ----------------------------------------------------------
    if(action === 'get_status' || action === 'status' || action === undefined){
        const state = await isLocked()
        return {
            status: 'success',
            locked: state.locked,
            detectionSource: state.source,
            // guestimate alongside a lone warning not to count on idle math
            hint: state.locked === null ? 'Could not determine lock state (no KDE screensaver D-Bus and no loginctl).' : undefined
        }
    }

    // ---- lock the screen -------------------------------------------------
    if(action === 'lock'){
        for(const bin of ['qdbus6' , 'qdbus']){
            const res = await runCommand(bin , [SCREENSAVER , '/ScreenSaver' , 'org.freedesktop.ScreenSaver.Lock'])
            if(!res.error){
                return { status: 'success' , actionExecuted: 'lock' , method: `kde (${bin})` }
            }
        }
        const session = await graphicalSession()
        if(session){
            const res = await runCommand('loginctl' , ['lock-session' , session])
            if(!res.error){
                return { status: 'success' , actionExecuted: 'lock' , method: 'loginctl' , details: res.output.trim() }
            }
        }
        return { status: 'error' , message: 'Could not lock the screen (no KDE screensaver on D-Bus and loginctl lock failed).' }
    }

    // ---- keep the box awake -----------------------------------------------
    if(action === 'inhibit'){
        const runtimeSeconds = Math.max(60 , Math.min(seconds && Number.isFinite(Number(seconds)) ? Number(seconds) : SAFE_DEFAULT_SECONDS , 86400 * 7))
        const hold = (what || 'sleep:idle').split(',').map(w => w.trim()).filter(Boolean)
        const why = String(reason || 'JARVIS keeping the machine awake on request').slice(0 , 200)
        const whatArg = hold.join(':')

        const p = spawn('systemd-inhibit' , [
            '--what=' + whatArg ,
            '--mode=block' ,
            '--who=JARVIS' ,
            '--why=' + why ,
            'sleep' ,
            String(runtimeSeconds)
        ] , { stdio: 'ignore' , detached: true })
        const errored = await new Promise((resolve) => {
            p.once('error' , () => resolve(true))
            p.once('spawn' , () => resolve(false))
        })
        if(errored){
            return { status: 'error' , message: 'systemd-inhibit is not available — cannot hold the system awake.' }
        }
        p.unref()
        const until = new Date(Date.now() + runtimeSeconds * 1000)
        try {
            writeFileSync(STATE_FILE , JSON.stringify({ pid: p.pid , reason: why , what: whatArg , until: until.toISOString(), created: new Date().toISOString() } , null , 2))
        } catch (e) {
            return { status: 'error' , message: 'Created inhibitor but could not persist its pid: ' + String(e) }
        }
        return {
            status: 'success',
            actionExecuted: 'inhibit',
            for: runtimeSeconds,
            holds: hold,
            until: until.toISOString(),
            pid: p.pid
        }
    }

    // ---- release keep-awake ------------------------------------------------
    if(action === 'uninhibit'){
        if(!existsSync(STATE_FILE)){
            return { status: 'success' , actionExecuted: 'uninhibit', alreadyReleased: true }
        }
        let state
        try {
            state = JSON.parse(readFileSync(STATE_FILE , 'utf-8'))
        } catch (e) {
            return { status: 'error' , message: 'Corrupt inhibitor state file: ' + String(e) }
        }
        try {
            process.kill(state.pid , 'SIGTERM')
        } catch (e) { /* already dead — fine */ }
        try { unlinkSync(STATE_FILE) } catch (e) { /* fine */ }
        return { status: 'success' , actionExecuted: 'uninhibit' , released: { pid: state.pid , reason: state.reason , until: state.until } }
    }

    return { status: 'error' , message: `Unknown action: ${action}. Use get_status, lock, inhibit, or uninhibit.` }
}