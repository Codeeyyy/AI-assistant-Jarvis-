
import { spawn } from 'node:child_process'
import { readdirSync, readFileSync, existsSync } from 'node:fs'

function runCommand(cmd , args){
    return new Promise((resolve , reject)=>{
        const executable = spawn(cmd , args)
        let err = ""
        let out = ""
        executable.stdout.on('data' , (d) => { out += d })
        executable.stderr.on('data' , (d) => { err += d })

        executable.on('error' , (e) => reject({ error: e }))
        executable.on('close' , () => resolve({ output: out , error: err }))


    })
}

function parseUpowerInfo(text){
    const info = {}
    for(const line of text.split('\n')){
        const idx = line.indexOf(':')
        if(idx < 0) continue
        const key = line.slice(0 , idx).trim()
        const val = line.slice(idx + 1).trim()
        if(key && val) info[key] = val
    }
    return info
}

async function batteryDevice(name){
    try {
        const res = await runCommand('upower' , ['-i' , `/org/freedesktop/UPower/devices/battery_${name}`])
        if(res.error) return null

        const info = parseUpowerInfo(res.output)
        if(!info['native-path']) return null

        return info

        
    } catch (e) {
        return null
    }
}

function powerSupplies(){
    try {
        return readdirSync('/sys/class/power_supply')
    } catch (e) {
        return []
    }
}

function acOnline(dirName){
    const p = `/sys/class/power_supply/${dirName}/online`
    if(!existsSync(p)) return null
    const v = readFileSync(p , 'utf-8').trim()
    if(v === '1') return true
    if(v === '0') return false
    return null
}

export async function tool(args = {}){
    const supplies = powerSupplies()
    const acNames = supplies.filter(d => /^(AC|ACAD|ADP)/.test(d))
    const mains = acNames.length ? acNames.map(acOnline).find(v => typeof v === 'boolean') ?? null : null

    const reactors = []
    const batNames = supplies.filter(d => /^BAT/.test(d))
    for(const name of batNames){
        const info = await batteryDevice(name)
        if(!info) continue
        reactors.push({
            name,
            model: info['model_name'] || null,
            percentage: info.percentage ? parseFloat(info.percentage) : null,
            state: info.state || null,
            energy_rate_w: info['energy-rate'] ? parseFloat(info['energy-rate']) : null,
            time_to_full_min: info['time to full'] ? parseFloat(info['time to full']) : null,
            time_to_empty_min: info['time to empty'] ? parseFloat(info['time to empty']) : null,
            capacity_health_percent: info.capacity ? parseFloat(info.capacity) : null,
            capacity_level: info['capacity-level'] || null
        })
    }

    let powerProfile = { current: null , available: [] }
    try {
        const cur = await runCommand('powerprofilesctl' , ['get'])
        powerProfile.current = (cur.output || '').trim() || null
        const list = await runCommand('powerprofilesctl' , ['list'])
        const avail = (list.output || '').match(/^\s*\*?\s*([\w-]+):$/gm) || []
        powerProfile.available = avail.map(m => m.replace(/^\s*\*?\s*/ , '').replace(/:$/, ''))
    } catch (e) {
        // powerprofilesctl not available — report null gracefully
    }

    const primary = reactors[0] || null
    let verdict
    if(!reactors.length){
        verdict = mains === true ? "Desktop runner — mains power, no battery to track." : "No battery detected and mains state unknown."
    } else if(mains === true){
        verdict = "Mains is feeding the reactor. Charge is safe."
    } else if(primary.percentage === null || primary.percentage === undefined){
        verdict = "Battery present but charge unreadable."
    } else if(primary.percentage <= 20){
        verdict = "Power's tight — plug the reactor in soon."
    } else if(primary.percentage <= 50){
        verdict = "About half a tank. Manageable, but mains would be wise for long runs."
    } else {
        verdict = "Plenty of charge. Reactor burning clean."
    }

    return {
        status: 'success',
        mains_power: mains,
        reactors,
        power_profile: powerProfile,
        verdict
    }
}