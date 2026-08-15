//Open application
import { spawn } from 'node:child_process'

function launchApp(appName){
    return new Promise((resolve , reject)=>{
        const executable = spawn(appName , [] , {
            detached: true,
            stdio: 'ignore'
        })

        executable.on('error' , (e)=>{
            reject({error : e })
        })

        executable.on('spawn' , ()=>{
            executable.unref()
            resolve({launched: true})
        })
    })
}

export async function tool(args = {}){
    const { appName } = args

    if (!appName) {
        return { status: 'error', message: 'No appName provided' }
    }

    try {
        const result = await launchApp(appName)
        return {
            status: 'success',
            appLaunched: appName,
            details: result
        }
    } catch (error) {
        return {
            status: 'error',
            message: `Could not launch '${appName}'`,
            details: error
        }
    }
}
