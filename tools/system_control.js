//System control 
import {spawn} from 'node:child_process'

// Machine-specific paths are configurable via env (defaults = author's Acer).
const HELPER = process.env.PREDATOR_HELPER || '/usr/local/bin/predator-sense-helper'
const PKEXEC_HELPER = process.env.PREDATOR_SYSFS_HELPER || '/home/raghavb/Coding/Predator/predator-sense/scripts/sysfs-helper.sh'
const KB_BASE = process.env.KB_BASE || '/sys/module/linuwu_sense/drivers/platform:acer-wmi/acer-wmi/four_zoned_kb'
const SENSE_DIR = process.env.PREDATOR_SENSE_DIR || '/sys/module/linuwu_sense/drivers/platform:acer-wmi/acer-wmi'

// Acer-specific hardware (fan + keyboard lighting) only exists on machines
// with the linuwu_sense kernel module installed. Guard so these actions fail
// cleanly (instead of crashing) on hardware without it.
import { existsSync } from 'node:fs'
const HAS_ACER_HW = existsSync(`${SENSE_DIR}/predator_sense/fan_speed`) ||
                    existsSync(`${SENSE_DIR}/nitro_sense/fan_speed`) ||
                    existsSync(`${KB_BASE}/four_zone_mode`)

const LIGHTING_MODES = {
  static: 0, breathing: 1, neon: 2, wave: 3,
  shifting: 4, zoom: 5, meteor: 6, twinkling: 7
}
const LIGHTING_DEFAULTS = {
  static:     { speed: 5, direction: 0, color: 'ff0000' },
  breathing:  { speed: 5, direction: 0, color: '0000ff' },
  neon:       { speed: 5, direction: 0, color: '000000' },
  wave:       { speed: 7, direction: 1, color: '000000' },
  shifting:   { speed: 5, direction: 1, color: 'ff0000' },
  zoom:       { speed: 6, direction: 0, color: '00ff00' },
  meteor:     { speed: 8, direction: 1, color: 'ff00ff' },
  twinkling:  { speed: 6, direction: 0, color: '00ffff' },
}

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

async function writeSysfs(filePath , value){
    try {
        const res = await runCommand(HELPER , ['write' , filePath , value])
        if (res.error && !res.output.trim()) {
            throw new Error(res.error.trim())
        }
        return res
    } catch (e) {
        const res = await runCommand('pkexec' , [PKEXEC_HELPER , 'write' , filePath , value])
        return res
    }
}

async function setFanSpeed(percent){
    const pct = percent !== undefined ? Math.max(0 , Math.min(100 , percent)) : 0

    for (const name of ['predator_sense' , 'nitro_sense']) {
        const path = `${SENSE_DIR}/${name}/fan_speed`
        try {
            const res = await writeSysfs(path , `${pct},${pct}`)
            if (!res.error) {
                return {
                    status: 'success',
                    actionExecuted: 'set_fan_speed',
                    valueProvided: pct,
                    details: res
                }
            }
        } catch (e) {
            // try next sense base
        }
    }
    return { status: 'error' , message: 'Could not locate fan_speed sysfs entry' }
}

async function applyLighting(modeName , speed , colorHex){
    const mode = LIGHTING_MODES[modeName]
    if (mode === undefined) {
        return { status: 'error' , message: `Unknown lighting mode: ${modeName}` }
    }

    const def = LIGHTING_DEFAULTS[modeName]
    const sp = speed !== undefined ? Math.max(0 , Math.min(9 , speed)) : def.speed
    let hex = (colorHex || def.color).replace('#','')
    const r = parseInt(hex.substring(0,2) , 16) || 0
    const g = parseInt(hex.substring(2,4) , 16) || 0
    const b = parseInt(hex.substring(4,6) , 16) || 0
    const value = `${mode},${sp},100,${def.direction},${r},${g},${b}`

    const res = await writeSysfs(`${KB_BASE}/four_zone_mode` , value)
    return {
        status: 'success',
        actionExecuted: `lighting_${modeName}`,
        speed: sp,
        color: `#${hex}`,
        details: res
    }
}

export async function tool(args = {}){
    const {action , value , color} = args

    // Predator keyboard global lighting modes (each is its own action)
    if (action && action.startsWith('lighting_')) {
        if(!HAS_ACER_HW){
            return { status: 'error' , message: "Keyboard lighting is only supported on Acer Predator/Nitro laptops with the linuwu_sense module (author's hardware)." }
        }
        const modeName = action.replace('lighting_' , '')
        try {
            const result = await applyLighting(modeName , value , color)
            return result
        } catch (error) {
            return { status: 'error' , details: error }
        }
    }

    // Predator fan speed (global percent, both CPU and GPU)
    if (action === 'set_fan_speed') {
        if(!HAS_ACER_HW){
            return { status: 'error' , message: "Fan control is only supported on Acer Predator/Nitro laptops with the linuwu_sense module (author's hardware)." }
        }
        return setFanSpeed(value)
    }

    let cmd = ''
    let cmdArgs = []

    switch(action){
        case 'volume_up':
            const incVal = value !== undefined ? value : +5;
            cmd = 'wpctl';
            cmdArgs = ['set-volume', '@DEFAULT_SINK@', `${incVal}%`];
            break;
        case 'volume_down':
            const decVal = value !== undefined ? value : -5;
            cmd = 'wpctl';
            cmdArgs = ['set-volume', '@DEFAULT_SINK@', `${decVal}%`];
            break;
        case 'set_volume':
            const vol = value !== undefined ? value : 50;
            cmd = 'wpctl';
            cmdArgs = ['set-volume', '@DEFAULT_SINK@', `${vol}%`];
            break;
        case 'mute':
            cmd = 'wpctl';
            cmdArgs = ['set-mute', '@DEFAULT_SINK@', '1'];
            break;
        case 'unmute':
            cmd = 'wpctl';
            cmdArgs = ['set-mute', '@DEFAULT_SINK@', '0'];
            break;
        case 'set_brightness':
            const brightness = value !== undefined ? value : 50;
            cmd = 'brightnessctl';
            cmdArgs = ['set', `${brightness}%`];
            break;
        case 'power_saver':
            cmd = 'powerprofilesctl';
            cmdArgs = ['set', 'power-saver'];
            break;
        case 'balanced':
            cmd = 'powerprofilesctl';
            cmdArgs = ['set', 'balanced'];
            break;
        case 'performance':
            cmd = 'powerprofilesctl';
            cmdArgs = ['set', 'performance'];
            break;
        default:
            return { status: 'error', message: `Unknown action: ${action}` };
    }
    try {
        const output = await runCommand(cmd , cmdArgs)
        return {
            status: 'success',
            actionExecuted: action,
            valueProvided: value,
            details: output
        }
    } catch (error) {
        return {status: 'error',
                details: output
        }
    }
}
