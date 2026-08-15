//Move or rename a file/directory
import { rename , mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'

export async function tool(args = {}){
    const { path , new_path } = args

    if(!path) return { status: 'error' , message: 'path is required' }
    if(!new_path) return { status: 'error' , message: 'new_path is required' }

    try {
        await mkdir(dirname(new_path) , { recursive : true })
        await rename(path , new_path)
        return { status: 'success' , action: 'move_file' , path , new_path }
    } catch (error) {
        return { status: 'error' , message: String(error) }
    }
}