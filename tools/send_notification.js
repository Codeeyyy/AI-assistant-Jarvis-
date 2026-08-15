//Show a native OS desktop notification
import { spawn } from 'node:child_process'

export async function tool(args = {}){
    const { title , message } = args

    if(!title) return { status: 'error' , message: 'title is required' }
    if(!message) return { status: 'error' , message: 'message is required' }

    try {
        return await new Promise((resolve) => {
            const p = spawn('notify-send' , [String(title) , String(message)])
            p.on('error' , (e) => resolve({ status: 'error' , message: String(e) }))
            p.on('close' , (code) => resolve({
                status: code === 0 ? 'success' : 'error',
                action: 'send_notification',
                title,
                details: { code }
            }))
        })
    } catch (error) {
        return { status: 'error' , message: String(error) }
    }
}