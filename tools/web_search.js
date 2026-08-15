const SEARXNG_URL = process.env.SEARXNG_URL || "http://127.0.0.1:8888/search";


export async function tool(args = {}){
    const {query} = args 

    try {
        const url = `${SEARXNG_URL}?q=${encodeURIComponent(query)}&format=json`;
        const res = await fetch(url, { signal: AbortSignal.timeout(15000) })
        if (!res.ok) {
            return { status: "error", error: `SearXNG returned HTTP ${res.status}` }
        }
        const result = (await res.json()).results
        if (result[0]){
            return {status : "success" , query : query , results : result.slice(0 , 4)}            
        }
        
        return {status : "failed" , results : "No results found"}
        
    } catch (error) {
        return {status : "error" , error : error.message}
    }
}