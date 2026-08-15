//Append text to the end of a file (creates the file if missing)
import { appendFile , mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'

export async function tool(args = {}){
    const { path , content } = args

    if(!path) return { status: 'error' , message: 'path is required' }
    if(content === undefined) return { status: 'error' , message: 'content is required' }

    try {
        await mkdir(dirname(path) , { recursive : true })
        await appendFile(path , String(content) , 'utf8')
        return { status: 'success' , action: 'append_file' , path }
    } catch (error) {
        return { status: 'error' , message: String(error) }
    }
}