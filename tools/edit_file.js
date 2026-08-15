//Surgical edit: replace a specific string in a file (first occurrence by default)
import { readFile , writeFile } from 'node:fs/promises'

export async function tool(args = {}){
    const { path , old_text , new_text , replace_all } = args

    if(!path) return { status: 'error' , message: 'path is required' }
    if(old_text === undefined) return { status: 'error' , message: 'old_text is required' }
    if(new_text === undefined) return { status: 'error' , message: 'new_text is required' }

    try {
        const text = await readFile(path , 'utf8')

        if (replace_all) {
            if(!text.includes(old_text)) {
                return { status: 'error' , message: 'old_text not found in file' }
            }
            const replaced = text.split(old_text).join(new_text)
            await writeFile(path , replaced , 'utf8')
            const count = text.split(old_text).length - 1
            return { status: 'success' , action: 'edit_file' , path , details: { replacements: count } }
        }

        const idx = text.indexOf(old_text)
        if(idx === -1) {
            return { status: 'error' , message: 'old_text not found in file' }
        }
        const replaced = text.slice(0 , idx) + new_text + text.slice(idx + old_text.length)
        await writeFile(path , replaced , 'utf8')
        return { status: 'success' , action: 'edit_file' , path , details: { replacements: 1 } }
    } catch (error) {
        return { status: 'error' , message: String(error) }
    }
}