//System diagnostics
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

export async function tool(args = {}){
    const { target = 'all' } = args

    try {
        const diagnostics = {}

        if (target === 'all' || target === 'cpu') {
            const cpu = await runCommand('/bin/bash', [
                '-c',
                "top -bn1 | grep 'Cpu(s)' | awk '{print $2}'"
            ])
            const cores = await runCommand('nproc', [])
            diagnostics.cpu = {
                load_percent: parseFloat(cpu.output.trim()) || null,
                cores: parseInt(cores.output.trim(), 10) || null
            }
        }

        if (target === 'all' || target === 'memory') {
            const mem = await runCommand('free', ['-m'])
            const lines = mem.output.trim().split('\n')
            const parts = lines[1].split(/\s+/)
            diagnostics.memory = {
                total_mb: parseInt(parts[1], 10),
                used_mb: parseInt(parts[2], 10),
                free_mb: parseInt(parts[3], 10),
                available_mb: parseInt(parts[6], 10)
            }
        }

        if (target === 'all' || target === 'gpu') {
            const gpu = await runCommand('sensors', [])
            diagnostics.gpu = {
                raw: gpu.output.trim()
            }
        }

        if (target === 'all' || target === 'battery') {
            const bat = await runCommand('/bin/bash', [
                '-c',
                "cat /sys/class/power_supply/BAT*/capacity 2>/dev/null || echo 'No battery found'"
            ])
            const percentage = parseInt(bat.output.trim(), 10)
            diagnostics.battery = {
                percentage: isNaN(percentage) ? null : percentage
            }
        }

        return {
            status: 'success',
            target: target,
            details: diagnostics
        }
    } catch (error) {
        return {
            status: 'error',
            details: error
        }
    }
}
