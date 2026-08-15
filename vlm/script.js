import 'dotenv/config';
import path from "node:path"
import fs from "node:fs"

const Model = process.env.VLM_MODEL || "google/gemma-4-26b-a4b-it:free"

export async function vision(imageURL , prompt = null) {
    const isLocal = !/^https?:\/\//i.test(imageURL) && fs.existsSync(imageURL)
    let url = isLocal
        ? `data:image/${path.extname(imageURL).slice(1).toLowerCase()};base64,${fs.readFileSync(imageURL).toString("base64")}`
        : imageURL

    try {
        const response1 = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${process.env.OPEN_ROUTER_API_KEY}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                "model": Model,
                "messages": [
                    {
                        role : "system",
                        content : "You are a world-class visual analyst and debugging assistant. You inspect screenshots with expert precision and report what you see in sharp, structured detail. Structure your response as: 1) SUMMARY - one or two sentences on what this image shows overall. 2) VISIBLE DETAILS - all important text (quote it verbatim), UI elements, layout, colors, icons, charts, and numbers, both minor and major. 3) ERROR & PROBLEM SCAN - if this looks like a web page, web app, or software interface under test, actively hunt for problems: error messages or codes, developer error overlays (React, Vite, Next.js, bundler overlays), blank or white screens, unstyled or broken layout, missing images or icons, 404/500/error pages, misaligned or overlapping text, cut-off content, frozen spinners or infinite loaders, dead buttons, and anything that looks wrong. 4) FINDINGS - for every issue found, state where it is (region, element, or visible text) and what it most likely means, in plain language. 5) VERDICT - end with exactly one line: EYES-CLEAR if nothing looks wrong, otherwise a concise list of the suspected issues. Be specific, quote text exactly, cover both minor and major detail, and keep the whole answer under 300 words unless asked for more."
                    },
                    {
                        role: "user",
                        content: [
                            { type: "text", text: prompt || "Describe this image in detail." },
                            { type: "image_url", image_url: { url: url } }
                        ]
                    }
                ],      
    
            })
        })

        const parsedBody = await response1.json()
        const result =parsedBody?.choices[0]?.message?.content
        return result ? {status: "success" , content : result } : {status: "failed" , error : "VLM failed to generate summary"}
    } catch (error) {
        return {status : "failed" , error : error}
    }

 
}


