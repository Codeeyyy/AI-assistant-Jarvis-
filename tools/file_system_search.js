//File system search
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
    const { action , path , search_pattern } = args

    if (!action) {
        return { status: 'error', message: 'No action provided' }
    }

    try {
        if (action === 'find') {
            if (!path || !search_pattern) {
                return { status: 'error', message: 'Both path and search_pattern are required for find action' }
            }
            const result = await runCommand('find', [path, '-name', search_pattern])
            return {
                status: result.error ? 'error' : 'success',
                actionExecuted: action,
                path: path,
                search_pattern: search_pattern,
                details: {
                    output: result.output,
                    error: result.error
                }
            }
        }

        if (action === 'read') {
            if (!path) {
                return { status: 'error', message: 'path is required for read action' }
            }
            const result = await runCommand('cat', [path])
            return {
                status: result.error ? 'error' : 'success',
                actionExecuted: action,
                path: path,
                details: {
                    output: result.output,
                    error: result.error
                }
            }
        }

        if (action === 'mkdir') {
            if (!path) {
                return { status: 'error', message: 'path is required for mkdir action' }
            }
            const result = await runCommand('mkdir', ['-p', path])
            return {
                status: result.error ? 'error' : 'success',
                actionExecuted: action,
                path: path,
                details: {
                    output: result.output,
                    error: result.error
                }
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
