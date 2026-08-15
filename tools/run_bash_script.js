//Run a bash command and capture output, with timeout + spill-to-file for huge output
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const DEFAULT_TIMEOUT = 60000
const DEFAULT_MAX_OUTPUT = 8000
const HARD_CAP = 200000

function truncateAndSpill(text , maxOutput , label){
    const tooBig = text.length > maxOutput
    if(!tooBig) return { text , spillFile: null }
    const spillFile = path.join(os.tmpdir() , `jarvis_${label}_${Date.now()}.log`)
    fs.writeFileSync(spillFile , text)
    return {
        text: text.slice(0 , maxOutput) + `\n... [output truncated; full ${label} saved at ${spillFile}]`,
        spillFile
    }
}

function executeBash(commandString , cwd , timeoutMs , maxOutput){
    return new Promise((resolve) => {
        const child = spawn('/bin/bash' , ['-c' , commandString] , {
            cwd: cwd || process.cwd()
        })

        let stdout = ''
        let stderr = ''

        child.stdout.on('data' , (data) => {
            if(stdout.length < HARD_CAP) stdout += data.toString().slice(0 , HARD_CAP - stdout.length)
        })

        child.stderr.on('data' , (data) => {
            if(stderr.length < HARD_CAP) stderr += data.toString().slice(0 , HARD_CAP - stderr.length)
        })

        let timedOut = false
        const timer = setTimeout(() => {
            timedOut = true
            child.kill('SIGKILL')
        } , timeoutMs)

        child.on('error' , (err) => {
            clearTimeout(timer)
            resolve({
                status: 'error',
                error: err.message,
                hint: cwd ? `Is the cwd valid? '${cwd}'` : err.message
            })
        })

        child.on('close' , (code) => {
            clearTimeout(timer)
            const stdoutProc = truncateAndSpill(stdout , maxOutput , 'stdout')
            const stderrProc = truncateAndSpill(stderr , maxOutput , 'stderr')
            resolve({
                status: timedOut ? 'timeout' : (code === 0 ? 'success' : 'failed'),
                exitCode: code,
                timedOut,
                stdout: stdoutProc.text.trim(),
                stderr: stderrProc.text.trim(),
                spilled: {
                    stdout: stdoutProc.spillFile,
                    stderr: stderrProc.spillFile
                }
            })
        })
    })
}

export async function tool(args = {}){
    const { command , cwd , timeout , max_output } = args

    if(!command) {
        return { status: 'error' , message: 'No command provided' }
    }

    const timeoutMs = Math.max(1000 , Number(timeout) || DEFAULT_TIMEOUT)
    const maxOutput = Math.max(500 , Number(max_output) || DEFAULT_MAX_OUTPUT)

    try {
        const result = await executeBash(command , cwd , timeoutMs , maxOutput)
        return result
    } catch (err) {
        return {
            status: 'error',
            message: err.message
        }
    }
}