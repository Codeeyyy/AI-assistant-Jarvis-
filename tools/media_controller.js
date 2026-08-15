// Suit's media deck — control whatever music/video player is running via MPRIS.
// Drives the D-Bus MPRIS interface directly (qdbus6/qdbus) so it works on KDE
// without playerctl; falls back to playerctl if that is installed.
import { spawn } from 'node:child_process'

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

const DBUS_BINS = ['qdbus6' , 'qdbus']
const MPRIS_PREFIX = 'org.mpris.MediaPlayer2.'
const MPRIS_PATH = '/org/mpris/MediaPlayer2'

// Find running MPRIS players. Returns null (no players) or a descriptor with a
// strategy ('dbus' or 'playerctl') plus the player handles.
async function listPlayers(){
    for(const bin of DBUS_BINS){
        const res = await runCommand(bin , [])
        if(res.error) continue
        const players = [...new Set(
            res.output.split('\n')
                .map(l => l.trim())
                .filter(l => l.startsWith(MPRIS_PREFIX))
        )]
        // 'playerctld' is a proxy, not a real player — skip it if real ones exist
        const real = players.filter(n => !n.includes('playerctld'))
        const chosen = (real.length ? real : players).filter(n => !n.includes('playerctld'))
        if(chosen.length) return { bin , mode: 'dbus' , players: chosen }
        if(players.length) return { bin , mode: 'dbus' , players }
    }
    const pctl = await runCommand('playerctl' , ['--list-all'])
    if(!pctl.error && pctl.output.trim()){
        return { mode: 'playerctl' , players: pctl.output.trim().split('\n').map(l => l.trim()) }
    }
    return null
}

// Pick the player to control: prefer one that is currently Playing, then
// paused, then fall back to the first that responds.
async function pickPlayer(descriptor){
    for(const player of descriptor.players){
        const info = await dbusPlayerInfo(descriptor.bin , player)
        if(info.playback === 'Playing') return { service: player , info }
    }
    for(const player of descriptor.players){
        const info = await dbusPlayerInfo(descriptor.bin , player)
        if(info.playback === 'Paused') return { service: player , info }
    }
    return { service: descriptor.players[0] , info: null }
}

function parseMetadata(text){
    const pairs = {}
    for(const line of (text || '').split('\n')){
        const m = line.match(/^\s*(xesam:[a-zA-Z_]+):\s*(.*)$/)
        if(m) pairs[m[1]] = m[2].trim()
    }
    const unq = (s) => (s || '').replace(/^"(.*)"$/ , '$1').trim()
    let artist = null
    const artists = (pairs['xesam:artist'] || '').match(/"([^"]+)"/g)
    if(artists){
        artist = artists.map(s => s.replace(/"/g , '')).join(', ')
    } else if(pairs['xesam:artist']){
        artist = unq(pairs['xesam:artist'])
    }
    return {
        title: unq(pairs['xesam:title']) || null,
        artist: artist || null,
        album: unq(pairs['xesam:album']) || null
    }
}

async function dbusProp(bin , service , iface , prop){
    return runCommand(bin , [service , MPRIS_PATH , 'org.freedesktop.DBus.Properties.Get' , iface , prop])
}

async function dbusPlayerInfo(bin , service){
    const state = await dbusProp(bin , service , 'org.mpris.MediaPlayer2.Player' , 'PlaybackStatus')
    const meta = await dbusProp(bin , service , 'org.mpris.MediaPlayer2.Player' , 'Metadata')
    return {
        playback: (state.output || '').trim() || (state.error ? 'error' : null),
        error: state.error || meta.error || null,
        ...parseMetadata(meta.output || '')
    }
}

const DBUS_METHOD = {
    play: 'Play',
    pause: 'Pause',
    play_pause: 'PlayPause',
    playpause: 'PlayPause',
    next: 'Next',
    previous: 'Previous',
    prev: 'Previous',
    stop: 'Stop'
}

const PCTL_ARG = {
    play: 'play',
    pause: 'pause',
    play_pause: 'play-pause',
    playpause: 'play-pause',
    next: 'next',
    previous: 'previous',
    prev: 'previous',
    stop: 'stop'
}

export async function tool(args = {}){
    const { action } = args

    const descriptor = await listPlayers()
    if(!descriptor){
        return { status: 'error' , message: 'No media player is currently running (no MPRIS player on the D-Bus session and playerctl is not installed).' }
    }

    // -- status / who's playing
    if(action === 'status' || action === 'info' || action === 'now_playing' || action === undefined){
        const desks = []
        const unavailable = []
        for(const player of descriptor.players){
            const info = descriptor.mode === 'dbus'
                ? await dbusPlayerInfo(descriptor.bin , player)
                : { playback: null , title: null , artist: null , album: null }
            if(info.error || info.playback === 'error'){
                unavailable.push({ player , error: info.error })
            } else {
                desks.push({ player , playback: info.playback , title: info.title , artist: info.artist , album: info.album })
            }
        }
        return {
            status: 'success',
            players: desks,
            unavailable: unavailable.length ? unavailable : undefined
        }
    }

    const methodArg = action.replace(/-/g , '_')
    if(descriptor.mode === 'playerctl'){
        const arg = PCTL_ARG[methodArg]
        if(!arg) return { status: 'error' , message: `Unknown action: ${action}` }
        const res = await runCommand('playerctl' , [arg])
        if(res.error) return { status: 'error' , message: res.error }
        return { status: 'success' , actionExecuted: action , details: res.output.trim() }
    }

    const method = DBUS_METHOD[methodArg]
    if(!method) return { status: 'error' , message: `Unknown action: ${action}` }

    const { service } = await pickPlayer(descriptor)
    const res = await runCommand(descriptor.bin , [service , MPRIS_PATH , `org.mpris.MediaPlayer2.Player.${method}`])
    if(res.error) return { status: 'error' , message: res.error }

    const info = await dbusPlayerInfo(descriptor.bin , service)
    return {
        status: 'success',
        actionExecuted: action,
        controlledPlayer: service,
        nowPlaying: info
    }
}