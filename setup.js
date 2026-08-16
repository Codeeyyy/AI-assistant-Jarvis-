#!/usr/bin/env node
// JARVIS project bootstrap: asks for a few personalization details, generates
// a personalized sysInstruction.txt, Memory/memory.json, and .env, and can
// install all dependencies with --install.
// The assistant name is fixed to JARVIS.
//
//   node setup.js                     interactive
//   node setup.js --install           install deps + models
//   node setup.js --user John --wake-word hey_jarvis
//                                     non-interactive (add --install to install)

import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline/promises'
import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { dir } from './paths.js'

const WAKE_WORDS = ['alexa', 'hey_mycroft', 'hey_jarvis', 'timer', 'weather']

const SETUP_DIR = path.dirname(fileURLToPath(import.meta.url))
const TPL = (f) => path.join(SETUP_DIR, 'setup', 'templates', f)

// ---- arg parsing ----------------------------------------------------------
const args = {}
for (let i = 2; i < process.argv.length; i++) {
    const a = process.argv[i]
    if (a.startsWith('--')) {
        const rawKey = a.slice(2).toLowerCase().replace(/-/g, '_')
        const key = rawKey === 'name' ? 'assistant_name' : rawKey
        const val = process.argv[i + 1] && !process.argv[i + 1].startsWith('--')
            ? process.argv[i + 1]
            : true
        args[key] = val
        if (val !== true) i++
    }
}
const force = !!args.force

// ---- helpers --------------------------------------------------------------
const warn = (msg) => console.log(`  ! ${msg}`)
const info = (msg) => console.log(`  - ${msg}`)
const ok = (msg) => console.log(`  ✓ ${msg}`)

const exists = (p) => fs.existsSync(p)

function template(input, vars) {
    return input.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (_, k) => {
        if (vars[k] === undefined) {
            warn(`missing template var {{${k}}}`)
            return `{{${k}}}`
        }
        return vars[k]
    })
}

async function confirmOverwrite(file, what) {
    if (!exists(file) || force) return true
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    const ans = await rl.question(`  ${what} already exists at ${file}. Overwrite? [y/N] `)
    rl.close()
    return ['y', 'yes'].includes(ans.trim().toLowerCase())
}

// ---- installer ------------------------------------------------------------
function run(cmd, extra = []) {
    info(`$ ${cmd} ${extra.join(' ')}`)
    const res = spawnSync(cmd, extra, { stdio: 'inherit', shell: false })
    if (res.status !== 0) throw new Error(`Command failed (${res.status}): ${cmd} ${extra.join(' ')}`)
}

async function download(url, dest) {
    const name = path.basename(dest)
    if (exists(dest)) { info(`Skipping ${name} (already present).`); return }
    info(`Downloading ${name} ...`)
    const res = await fetch(url)
    if (!res.ok) throw new Error(`Download failed (${res.status}) for ${url}`)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    const file = fs.createWriteStream(dest)
    await new Promise((resolve, reject) => {
        Readable.fromWeb(res.body).pipe(file)
            .on('finish', () => { file.close(); resolve() })
            .on('error', reject)
    })
    ok(`Downloaded ${name}`)
}

const MODELS = [
    {
        url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.tar.bz2',
        dest: 'stt/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.tar.bz2',
        extractTo: 'stt/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8',
    },
    {
        url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17.tar.bz2',
        dest: 'stt/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17.tar.bz2',
        extractTo: 'stt/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17',
    },
    {
        url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx',
        dest: 'stt/silero_vad.onnx',
    },
    {
        url: 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.fp16.onnx',
        dest: 'tts/kokoro-v1.0.fp16.onnx',
    },
    {
        url: 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin',
        dest: 'tts/voices-v1.0.bin',
    },
]

function hasModel(m) {
    const target = m.extractTo ? dir(m.extractTo) : dir(m.dest)
    return exists(target)
}

async function installModels() {
    for (const m of MODELS) {
        if (hasModel(m)) { info(`Skipping ${path.basename(m.extractTo || m.dest)} (already present).`); continue }
        await download(m.url, dir(m.dest))
        if (m.extractTo) {
            run('tar', ['xjf', dir(m.dest), '-C', dir('stt')])
            fs.rmSync(dir(m.dest), { force: true })
            ok(`Extracted ${path.basename(m.extractTo)}`)
        }
    }
}

async function installAll() {
    console.log('\n=== Installing dependencies ===\n')

    // --- 0. SearXNG secret key ----------------------------------------------
    const searxSettings = dir('searxng/settings.yml')
    if (exists(searxSettings)) {
        const cur = fs.readFileSync(searxSettings, 'utf-8')
        if (cur.match(/secret_key:\s*"(?!CHANGE_ME_)[0-9a-f]{32}"/)) {
            info('SearXNG secret key already set.')
        } else {
            const secret = [...randomBytes(16)].map(b => b.toString(16).padStart(2, '0')).join('')
            fs.writeFileSync(searxSettings, cur.replace(/secret_key:\s*"[^"]*"/, `secret_key: "${secret}"`))
            ok('Generated a fresh random SearXNG secret key.')
        }
    }

    // --- 1. Node deps -------------------------------------------------------
    if (!exists(dir('node_modules'))) {
        run('npm', ['install'])
        ok('npm dependencies installed.')
    } else {
        info('node_modules already present — skipping npm install.')
    }

    // --- 2. Python venv ------------------------------------------------------
    const py = dir('.venv/bin/python')
    if (!exists(py)) {
        run('python3', ['-m', 'venv', '.venv'])
        run(py, ['-m', 'pip', 'install', '--upgrade', 'pip'])
        run(py, ['-m', 'pip', 'install',
            'openwakeword', 'sounddevice', 'fastapi', 'uvicorn', 'numpy',
            'scipy', 'soundfile', 'sherpa-onnx', 'kokoro-onnx', 'pydantic',
        ])
        ok('.venv created with all Python deps.')
    } else {
        info('.venv already present — skipping Python install.')
    }

    // --- 3. SearXNG ----------------------------------------------------------
    const searxPy = dir('searxng/searx-pyenv/bin/python')
    const searxSrc = dir('searxng/searxng-src')
    if (!exists(searxPy) || !exists(searxSrc)) {
        info('SearXNG not found — cloning and installing into searxng/searx-* (this is the big one).')
        run('git', ['clone', '--depth', '1', 'https://github.com/searxng/searxng.git', searxSrc])
        run('python3', ['-m', 'venv', dir('searxng/searx-pyenv')])
        run(searxPy, ['-m', 'pip', 'install', '--upgrade', 'pip', 'setuptools', 'wheel'])
        run(searxPy, ['-m', 'pip', 'install', '-r', path.join(searxSrc, 'requirements.txt')])
        run(searxPy, ['-m', 'pip', 'install', '--no-build-isolation', '-e', searxSrc])
        ok('SearXNG installed.')
    } else {
        info('SearXNG already installed — skipping.')
    }

    // --- 4. Models -----------------------------------------------------------
    await installModels()
}

// ---- the questions --------------------------------------------------------
async function main() {
    console.log('\n=== JARVIS assistant setup ===\n')

    if (args.install) {
        await installAll()
        console.log('\n=== Installation complete ===\n')
    }

    const interactive = !Object.keys(args).some(k => k !== 'install')
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    const ask = async (q, def) => {
        if (!interactive && def !== undefined) return def
        const ans = await rl.question(`  ${q} ${def ? `[${def}]` : ''}: `)
        return ans.trim() || def
    }

    const assistantName = args.assistant_name || 'JARVIS'
    const userName = await ask('Your name', args.user || 'John')
    const wakeWord = (args.wake_word || 'hey_jarvis').toLowerCase()
    if (!WAKE_WORDS.includes(wakeWord)) {
        warn(`'${wakeWord}' is not a pretrained openwakeword model. Use one of: ${WAKE_WORDS.join(', ')}`)
    }
    const onlineDate = await ask(assistantName + ' online date (assistant "birthday", e.g. "August 6, 2026")', args.online || new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }))
    const codingDir = await ask('Coding directory (empty to skip a pinned entry)', args.coding || '')
    rl.close()

    const isoNow = new Date().toISOString()
    const vars = {
        ASSISTANT_NAME: assistantName,
        ASSISTANT_NAME_LOWER: assistantName.toLowerCase(),
        USER_NAME: userName,
        ONLINE_DATE: onlineDate,
        ISO_NOW: isoNow,
    }

    // ---- .env -------------------------------------------------------------
    const envPath = dir('.env')
    if (exists(envPath)) {
        info('.env already present — leaving it unchanged.')
    } else {
        const examplePath = dir('.env.example')
        if (exists(examplePath)) {
            fs.copyFileSync(examplePath, envPath)
            const wakeEnv = wakeWord && wakeWord.toLowerCase() !== 'hey_jarvis'
                ? `WAKE_WORD=${wakeWord.toLowerCase()}\n`
                : ''
            if (wakeEnv) {
                const envTxt = fs.readFileSync(envPath, 'utf-8')
                fs.writeFileSync(envPath,
                    envTxt.replace(/^WAKE_WORD=.*$/m, wakeEnv.trim()) +
                    (envTxt.match(/^WAKE_WORD=/m) ? '' : '\n' + wakeEnv))
            }
            fs.appendFileSync(envPath, `\n# Assistant online date (used for the DYNAMIC CONTEXT)\nJARVIS_BIRTHDATE=${onlineDate}\n`)
            fs.appendFileSync(envPath, `\n# Your name (used in tool descriptions and memory wording)\nUSER_NAME=${userName}\n`)
            ok(`Created ${envPath} from .env.example.`)
            info('Fill in OPEN_ROUTER_API_KEY before starting JARVIS.')
        } else {
            warn('No .env.example found; skipping .env creation.')
        }
    }

    // ---- sysInstruction.txt -----------------------------------------------
    const sysSrc = dir('sysInstruction.txt')
    if (await confirmOverwrite(sysSrc, 'sysInstruction.txt')) {
        const tpl = fs.readFileSync(TPL('sysInstruction.template.txt'), 'utf-8')
        fs.writeFileSync(sysSrc, template(tpl, vars))
        ok(`Generated ${sysSrc}`)
    } else {
        info('Skipped sysInstruction.txt.')
    }

    // ---- Memory/memory.json ------------------------------------------------
    const memDir = dir('Memory')
    const memPath = path.join(memDir, 'memory.json')
    if (await confirmOverwrite(memPath, 'Memory/memory.json')) {
        fs.mkdirSync(memDir, { recursive: true })
        const tpl = fs.readFileSync(TPL('memory.template.json'), 'utf-8')
        let out = template(tpl, vars)
        if (codingDir) {
            const escDir = JSON.stringify(codingDir).slice(1, -1)
            const pinned =
`    {
      "text": "${userName} always codes in his coding directory, ${escDir}, on this Linux system. Whenever I create a general coding/project file and he does not specify otherwise, I create it inside ${escDir}.",
      "created": "${isoNow}"
    },`
            out = out.replace('  "pinned": [\n', '  "pinned": [\n' + pinned + '\n')
        }
        fs.writeFileSync(memPath, out)
        ok(`Generated ${memPath}`)
    } else {
        info('Skipped Memory/memory.json.')
    }

    // ---- chat history ------------------------------------------------------
    const chatMemPath = dir('llm', 'chatMemory.json')
    if (!exists(chatMemPath)) {
        fs.mkdirSync(dir('llm'), { recursive: true })
        fs.writeFileSync(chatMemPath, JSON.stringify([]))
        ok(`Created ${chatMemPath}`)
    } else {
        info('chatMemory.json already present — leaving it unchanged.')
    }

    // ---- summary -----------------------------------------------------------
    console.log('\n=== Done ===')
    console.log(`  Assistant name : ${assistantName}`)
    console.log(`  User name      : ${userName}`)
    console.log(`  Wake word      : ${wakeWord.toLowerCase()} (configurable via WAKE_WORD in .env)`)
    console.log(`  Online date    : ${onlineDate}`)
    console.log('\nNext steps:')
    console.log('  1. Edit .env and set OPEN_ROUTER_API_KEY')
    console.log('  2. If you have not yet, run  node setup.js --install  to get deps and models')
    console.log('  3. Run ./start.fish')
}

main().catch((e) => {
    console.error('Setup failed:', e)
    process.exit(1)
})