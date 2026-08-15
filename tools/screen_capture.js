// Capture the screen (active window by default) to a PNG in /tmp
import { capture } from './_capture.js'

export async function tool(args = {}){
    const { target , path } = args
    return capture({ target , path })
}