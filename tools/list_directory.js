//List the contents of a directory (name, type, size)
import { readdir , stat } from 'node:fs/promises'
import { join } from 'node:path'

export async function tool(args = {}){
    const { path } = args

    if(!path) return { status: 'error' , message: 'path is required' }

    try {
        const entries = await readdir(path)
        const items = []
        for(const name of entries){
            const full = join(path , name)
            try {
                const s = await stat(full)
                items.push({ name , type: s.isDirectory() ? 'dir' : 'file' , size: s.size })
            } catch {
                items.push({ name , type: 'unknown' })
            }
        }
        return { status: 'success' , action: 'list_directory' , path , details: { count: items.length , entries: items } }
    } catch (error) {
        return { status: 'error' , message: String(error) }
    }
}