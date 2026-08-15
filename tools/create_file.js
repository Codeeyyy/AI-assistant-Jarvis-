//Create a new file (with content), creating parent folders if needed
import { mkdir , writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export async function tool(args = {}){
    const { path , content } = args

    if(!path) return { status: 'error' , message: 'path is required' }
    if(content === undefined) return { status: 'error' , message: 'content is required' }

    try {
        await mkdir(dirname(path) , { recursive : true })
        await writeFile(path , String(content) , 'utf8')
        return {
            status: 'success',
            action: 'create_file',
            path,
            details: { writtenBytes: String(content).length }
        }
    } catch (error) {
        return { status: 'error' , message: String(error) }
    }
}