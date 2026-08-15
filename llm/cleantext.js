export function cleanText(text){
    return text
    // -------------------------------------------------------------
    // 1. MARKDOWN & SYNTAX CLEANUP
    // -------------------------------------------------------------
    // Remove headers (#, ###)
    .replace(/^#{1,6}\s+/gm, '')
    // Remove horizontal rules (***, ---, ___)
    .replace(/^(?:[-*_]\s*){3,}$/gm, '')
    // Remove bold and italic formatting (*, **, _, __)
    .replace(/([*_]{1,3})(.*?)\1/g, '$2')
    // Remove code block wrappers (```js ... ``` and `code`)
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`([^`]+)`/g, '$1')
    // Remove blockquotes (>)
    .replace(/^>\s+/gm, '')
    // Remove bullet point markers (*, -, +)
    .replace(/^[\*\+]\s+/gm, '')
    // Remove numbered lists (1. , 2. )
    .replace(/^\d+\.\s+/gm, '')
    // Remove markdown links [text](url) -> keep only text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')

    // -------------------------------------------------------------
    // 2. TEMPERATURES & UNITS OF MEASURE
    // -------------------------------------------------------------
    // Temperatures: °C, deg C, degree C, °F, deg F, degree F
    .replace(/(\d+)\s*(?:°|deg(?:ree)?s?\s*)C\b/gi, '$1 degrees Celsius')
    .replace(/(\d+)\s*(?:°|deg(?:ree)?s?\s*)F\b/gi, '$1 degrees Fahrenheit')
    .replace(/(\d+)\s*°/g, '$1 degrees')

    // Speed & Acceleration
    .replace(/\b(\d+)\s*km\/h\b/gi, '$1 kilometers per hour')
    .replace(/\b(\d+)\s*kph\b/gi, '$1 kilometers per hour')
    .replace(/\b(\d+)\s*mph\b/gi, '$1 miles per hour')
    .replace(/\b(\d+)\s*m\/s\b/gi, '$1 meters per second')

    // Distance & Dimensions
    .replace(/\b(\d+)\s*km\b/gi, '$1 kilometers')
    .replace(/\b(\d+)\s*cm\b/gi, '$1 centimeters')
    .replace(/\b(\d+)\s*mm\b/gi, '$1 millimeters')
    .replace(/\b(\d+)\s*m\b/gi, '$1 meters')
    .replace(/\b(\d+)\s*ft\b/gi, '$1 feet')
    .replace(/\b(\d+)\s*in\b/gi, '$1 inches')

    // Weight & Mass
    .replace(/\b(\d+)\s*kg\b/gi, '$1 kilograms')
    .replace(/\b(\d+)\s*g\b/gi, '$1 grams')
    .replace(/\b(\d+)\s*lbs?\b/gi, '$1 pounds')

    // -------------------------------------------------------------
    // 3. CURRENCIES & SYMBOLS
    // -------------------------------------------------------------
    // $100 or $10.50 -> 100 dollars / 10.50 dollars
    .replace(/\$(\d+(?:\.\d+)?)/g, '$1 dollars')
    .replace(/€(\d+(?:\.\d+)?)/g, '$1 euros')
    .replace(/£(\d+(?:\.\d+)?)/g, '$1 pounds')
    .replace(/₹(\d+(?:\.\d+)?)/g, '$1 rupees')

    // Symbols & Operators
    .replace(/%/g, ' percent')
    .replace(/&/g, ' and ')
    .replace(/@/g, ' at ')
    .replace(/\+/g, ' plus ')
    .replace(/=/g, ' equals ')
    .replace(/\b#(\d+)/g, 'number $1') // #1 -> number 1

    // -------------------------------------------------------------
    // 4. COMMON SHORTHAND & ABBREVIATIONS
    // -------------------------------------------------------------
    .replace(/\bw\//gi, 'with ')
    .replace(/\be\.g\.,?/gi, 'for example,')
    .replace(/\bi\.e\.,?/gi, 'that is,')
    .replace(/\betc\./gi, 'et cetera.')
    .replace(/\bvs\./gi, 'versus')
    .replace(/\bapprox\./gi, 'approximately')

    // -------------------------------------------------------------
    // 5. WHITESPACE & PUNCTUATION CLEANUP FOR NATURAL PAUSES
    // -------------------------------------------------------------
    // Remove leftover isolated punctuation or symbols
    .replace(/[~^\/\\|]/g, ' ')
    // Collapse redundant spaces
    .replace(/[ \t]+/g, ' ')
    // Limit extra linebreaks to 2 max
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}