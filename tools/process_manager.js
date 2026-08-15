//Process manager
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
    const { action , process_name } = args

    if (!action) {
        return { status: 'error', message: 'No action provided' }
    }

    try {
        if (action === 'list') {
            const list = await runCommand('ps', ['-eo', 'pid,comm,%cpu,%mem'])
            return {
                status: 'success',
                actionExecuted: action,
                details: {
                    output: list.output,
                    error: list.error
                }
            }
        }

        if (action === 'kill') {
            if (!process_name) {
                return { status: 'error', message: 'process_name is required for kill action' }
            }

            const isPid = /^\d+$/.test(String(process_name).trim())

            if (isPid) {
                const result = await runCommand('kill', [String(process_name).trim()])
                return {
                    status: 'success',
                    actionExecuted: action,
                    process: process_name,
                    details: result
                }
            }

            const lookup = await runCommand('pgrep', ['-f', process_name])
            const pids = lookup.output.trim().split('\n').filter(Boolean)

            if (pids.length === 0) {
                return { status: 'error', message: `No process found matching: ${process_name}` }
            }

            const killArgs = ['-9']
            if (process_name.includes('/')) {
                killArgs.push(...pids)
            } else {
                killArgs.push(...pids)
            }

            const result = await runCommand('kill', killArgs)
            return {
                status: 'success',
                actionExecuted: action,
                process: process_name,
                terminatedPids: pids,
                details: result
            }
        }

        return { status: 'error', message: `Unknown action: ${action}` }
    } catch (error) {
        return {
            status: 'error',
            details: error
        }
    }
}
