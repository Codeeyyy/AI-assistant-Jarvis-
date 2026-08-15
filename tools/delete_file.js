//Delete a file
import { unlink } from 'node:fs/promises'

export async function tool(args = {}){
    const { path } = args

    if(!path) return { status: 'error' , message: 'path is required' }

    try {
        await unlink(path)
        return { status: 'success' , action: 'delete_file' , path }
    } catch (error) {
        return { status: 'error' , message: String(error) }
    }
}