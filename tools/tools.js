
const schema = [

  {
    type: "function",
    function: {
      name: "system_control",
      description: "Adjust hardware level controls like master volume, screen brightness, mute state, or power profiles.",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: [
              "volume_up", "volume_down", "set_volume", "mute", "unmute",
              "set_brightness", "power_saver", "balanced", "performance",
              "set_fan_speed",
              "lighting_static", "lighting_breathing", "lighting_neon",
              "lighting_wave", "lighting_shifting", "lighting_zoom",
              "lighting_meteor", "lighting_twinkling"
            ],
            description: "The hardware action to perform. 'set_fan_speed' sets the Acer Predator fan to a global percentage (both CPU and GPU); 0 = auto. Lighting actions set the Acer Predator keyboard backlight to a specific global animation mode: lighting_static (solid), lighting_breathing (fade in/out), lighting_neon (neon effect), lighting_wave (color wave across keys), lighting_shifting (color sweep), lighting_zoom (radiating pulse), lighting_meteor (streaking trail), lighting_twinkling (random twinkle). Pick the matching lighting_<mode> action rather than a generic lighting value."
          },
          value: {
            type: "number",
            description: "For 'set_volume' / 'set_brightness': target percentage (1 to 100). For 'set_fan_speed': fan percentage (0 to 100, where 0 = auto). For volume_up: positive value, volume_down: negative value (-1 to -100). For any lighting_<mode> action: the global animation speed from 0 (slow) to 9 (fast); omit to use the mode's default speed."
          },
          color: {
            type: "string",
            description: "Optional hex color (e.g. '#ff0000' for red) used by color-aware lighting modes (lighting_static, lighting_breathing, lighting_shifting, lighting_zoom, lighting_meteor, lighting_twinkling). Ignored by lighting_neon and lighting_wave. Omit to use the mode's default color."
          }
        },
        required: ["action"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "run_bash_script",
      description: "Execute a shell command or terminal script on the local system. Use only when lower-level system tools do not suffice. Runs in a subprocess with a 60s default timeout (kills on expiry, returns status 'timeout') and caps command output at 8000 chars per stream (overflow is spilled to a temp file; the returned 'spilled' paths contain the full output). Use cwd to run inside a specific folder, e.g. a project directory.",
      parameters: {
        type: "object",
        properties: {
          command: {
            type: "string",
            description: "The bash command or script string to run."
          },
          cwd: {
            type: "string",
            description: "Optional working directory to run the command in. Omit to use the project root."
          },
          timeout: {
            type: "number",
            description: "Optional timeout in milliseconds before the process is killed (default 60000, minimum 1000)."
          },
          max_output: {
            type: "number",
            description: "Optional maximum characters to return from each of stdout/stderr before truncating (default 8000, minimum 500)."
          }
        },
        required: ["command"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_system_diagnostics",
      description: "Retrieve real-time hardware telemetry including CPU load, RAM usage, GPU temperature, and battery percentage.",
      parameters: {
        type: "object",
        properties: {
          target: {
            type: "string",
            enum: ["all", "cpu", "memory", "gpu", "battery"],
            description: "Specific subsystem to check. Defaults to 'all'."
          }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "process_manager",
      description: "Inspect active running processes or terminate frozen/runaway applications by name or PID.",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["list", "kill"],
            description: "Whether to list running processes or kill a specific process."
          },
          process_name: {
            type: "string",
            description: "The executable name or PID to terminate (required if action is 'kill')."
          }
        },
        required: ["action"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_system_time_weather",
      description: "Fetch current weather, air quality, and timezone data for any location using Open-Meteo (geocoding, forecast, and air-quality APIs). The returned report is shaped as follows:\n\nLocation identity: 'name' (city/town), 'state' (region/province), 'dist' (district), 'latitude', 'longitude', 'elevation' (meters above sea level), 'timezone' (e.g. 'Asia/Kolkata'), 'timezone_abbreviation' (e.g. 'GMT+5:30'). Use these to state where the reading is from and to compute the local date/time (the 'weather.time' value is already local wall-clock time in that place).\n\nWeather block ('weather'): 'time' (local timestamp), 'temperature_2m' (celsius — see 'units' for the exact unit of every field), 'relative_humidity_2m' (%), 'is_day' (1 = daytime, 0 = night), 'wind_speed_10m' (km/h), 'weather_code' (an integer WMO weather code that you MUST translate into plain language): 0 = clear sky, 1 = mainly clear, 2 = partly cloudy, 3 = overcast; 45 = fog, 48 = depositing rime fog; 51 = light drizzle, 53 = moderate drizzle, 55 = dense drizzle; 56/57 = freezing drizzle; 61 = slight rain, 63 = moderate rain, 65 = heavy rain, 66/67 = freezing rain; 71 = slight snow, 73 = moderate snow, 75 = heavy snow, 77 = snow grains; 80 = slight rain showers, 81 = moderate rain showers, 82 = violent rain showers; 85 = slight snow showers, 86 = heavy snow showers; 95 = thunderstorm, 96/99 = thunderstorm with hail. Explain these to the user in everyday terms.\n\nAir quality block ('air_quality'): 'us_aqi' and 'european_aqi' (AQI index numbers — higher is worse; roughly 0–50 good, 51–100 moderate, 101–150 unhealthy for sensitive groups, 151+ unhealthy), plus pollutant concentrations 'pm2_5', 'pm10', 'ozone', 'nitrogen_dioxide' (units µg/m³). The 'units' and 'air_quality_units' objects map every field name to its measurement unit — consult them before quoting numbers.\n\nA 'status' of 'success' means the fetch worked. Use this tool for ANY user question about: current temperature, humidity, wind, sky/weather conditions, whether it is day or night, local time/timezone, elevation, or air quality for a given place.\n\nIMPORTANT for niche or lesser-known locations (small towns, villages, valleys, remote areas): the geocoder is unreliable with short names, so ALWAYS pass the full location string and prefer including state and country — e.g. 'Kullu, Himachal Pradesh, India' or 'Manali, Himachal Pradesh, India'. If the user's location is vague, ambiguous, or not the specific place they meant, expand it with the region/state/country where possible. If no location is given at all or the location is truly unknown, default to 'Manali, Himachal Pradesh, India'.",
      parameters: {
        type: "object",
        properties: {
          location: {
            type: "string",
            description: "City or region to get weather/time for. For niche, remote, or lesser-known places — especially towns and villages (e.g. Kullu, Manali) — always provide the FULL location including state and country, like 'Kullu, Himachal Pradesh, India', because the geocoder cannot reliably resolve short or generic names. Pass the exact specific place the user mentioned whenever possible. Only fall back to the default 'Manali, Himachal Pradesh, India' when the user gives no location or an unusable one."
          }
        }
      }
    }
  },

  // ==========================================
  // 💻 CATEGORY 2: Workspace & Developer Command
  // ==========================================
  {
    type: "function",
    function: {
      name: "open_application",
      description: "Launch desktop applications, software tools, or system utilities.",
      parameters: {
        type: "object",
        properties: {
          appName: {
            type: "string",
            description: "Executable name of the app (e.g. 'code', 'google-chrome', 'spotify', 'gnome-terminal', 'discord')."
          }
        },
        required: ["appName"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "file_system_search",
      description: "Locate files, inspect directory structures, read file content, or create folders.",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["find", "read", "mkdir"],
            description: "Operation to perform."
          },
          path: {
            type: "string",
            description: "Target file or folder path."
          },
          search_pattern: {
            type: "string",
            description: "File pattern or filename to search for if action is 'find'."
          }
        },
        required: ["action"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "clipboard_manager",
      description: "Read text from system clipboard or write text/code straight into it.",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["get", "set"],
            description: "Whether to read from or write to the clipboard."
          },
          content: {
            type: "string",
            description: "Text content to copy when action is 'set'."
          }
        },
        required: ["action"]
      }
    }
  },

  {
    type: "function",
    function: {
      name: "get_selected_text",
      description: "Read the text currently highlighted/selected on screen (Wayland primary selection), or the most recent clipboard text if there is no live selection. Use whenever Raghav refers to 'this', 'what I selected', 'the selected text', 'the text I copied', or asks you to read, explain, summarize, fix, continue, or act on text that is highlighted or copied.",
      parameters: {
        type: "object",
        properties: {}
      }
    }
  },

  {
    type: "function",
    function: {
      name: "get_active_window",
      description: "Identify the window or app Raghav is currently focused on. Returns the application name, window title, and pid. A SITUATIONAL CONTEXT block with this info is usually already injected each turn, but call this tool for a fresh read when Raghav asks what app or window he is in, or switches context mid-conversation.",
      parameters: {
        type: "object",
        properties: {}
      }
    }
  },

  // ==========================================
  // 📁 CATEGORY 3: File Operations
  // ==========================================
  {
    type: "function",
    function: {
      name: "create_file",
      description: "Create a new file with the given content, automatically creating any missing parent directories. Returns success or an error. Use for writing new scripts, configs, notes, code files, etc.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Full or relative path of the file to create" },
          content: { type: "string", description: "Full text content to write into the file" }
        },
        required: ["path", "content"]
      }
    }
  },

  {
    type: "function",
    function: {
      name: "edit_file",
      description: "Surgically edit an existing text file by replacing a specific old_text with new_text. Replaces only the first occurrence by default; set replace_all to true to replace every occurrence. Returns an error if old_text is not found. Prefer this over create_file when only a small part of a file needs changing.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Path of the file to edit" },
          old_text: { type: "string", description: "The exact text to find and replace" },
          new_text: { type: "string", description: "The replacement text" },
          replace_all: { type: "boolean", description: "If true, replace every occurrence; otherwise only the first (default false)" }
        },
        required: ["path", "old_text", "new_text"]
      }
    }
  },

  {
    type: "function",
    function: {
      name: "append_file",
      description: "Append text to the end of a file, creating the file (and parent dirs) if it does not exist yet. Use to add lines to logs, lists, notes, or growing files.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Path of the file to append to" },
          content: { type: "string", description: "Text to add at the end of the file" }
        },
        required: ["path", "content"]
      }
    }
  },

  {
    type: "function",
    function: {
      name: "delete_file",
      description: "Permanently delete a file. Returns success or an error (e.g. file not found). Confirm with the user before deleting anything important.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Path of the file to delete" }
        },
        required: ["path"]
      }
    }
  },

  {
    type: "function",
    function: {
      name: "move_file",
      description: "Move or rename a file or directory to a new path, creating missing parent directories. Use for renames, reorganizing folders, or moving files between locations.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Current path of the file or directory" },
          new_path: { type: "string", description: "Destination path or new name" }
        },
        required: ["path", "new_path"]
      }
    }
  },

  {
    type: "function",
    function: {
      name: "list_directory",
      description: "List the contents of a directory: returns an array of entries with name, type (file/dir), and size in bytes. Use to browse folders, confirm what files exist, or find where things live.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Path of the directory to list" }
        },
        required: ["path"]
      }
    }
  },

  {
    type: "function",
    function: {
      name: "send_notification",
      description: "Show a native desktop notification popup with a title and message. Use to notify Raghav asynchronously, e.g. after finishing a long task, when he asked to be reminded, or to surface results he should look at.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "Notification title" },
          message: { type: "string", description: "Notification body text" }
        },
        required: ["title", "message"]
      }
    }
  },

  // ==========================================
  // 🌐 CATEGORY 4: Web & Live Intelligence
  // ==========================================
  {
    type: "function",
    function: {
      name: "web_search",
      description: "Query real-time news, facts, current events, and live documentation from the internet via the local SearXNG metasearch instance. Use this whenever the user asks about recent events, unknown facts, prices, or anything potentially after your knowledge cutoff. Returns an object with 'status' ('success', 'failed', or 'error'), the 'query' used, and up to 4 'results'. Each result contains 'title', 'url', 'content' (a SHORT 150-165 character snippet from the search engine, NOT the full page text), 'engine', and 'score'. Treat snippets as leads: if a snippet is too thin to answer the user, fetch the page using the 'url' with a webpage-fetching tool rather than guessing.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Search engine query string. Use concise keywords; SearXNG also accepts engine syntax such as 'site:github.com searxng' when a specific source is needed."
          }
        },
        required: ["query"]
      }
    }
  },

  // ==========================================
  // 🧠 CATEGORY 5: Long-Term Memory
  // ==========================================
  {
    type: "function",
    function: {
      name: "memory",
      description: "Save, update, delete, promote, or recall long-term memories about Raghav. Categories: pinned (critical, always-injected facts that must never be buried — e.g. company, identity), current_goals (goals being worked on now), completed_goals (old, finished goals), projects (ongoing work), facts (enduring realities about Raghav or his setup), preferences (likes, dislikes, defaults), notes (anything else worth keeping, treated as ephemeral and searchable). Use action 'save' when Raghav states a new goal, says a goal is finished (save under completed_goals), reveals a fact, preference, or project detail, or asks you to remember something. Use action 'update' to fix stale or outdated entries. Use action 'delete' to remove obsolete, contradicted, or irrelevant entries. Use action 'promote' to move an enduring note up into a structured category (facts or preferences) when it keeps recurring or describes a stable trait. Use action 'recall' before answering questions about past work, old goals, decisions, or anything not present in your injected memory block. Critical enduring facts — like Raghav's company or core identity — belong in 'pinned' so they are shown to you every single turn and rank highest on recall; keep 'pinned' sparse and only for the most important entries.",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["save", "recall", "list", "update", "delete", "promote"],
            description: "save = store a new memory entry, recall = search for relevant entries, list = show recent entries (optionally per category), update = replace the text of an existing entry, delete = remove matching entries, promote = move a matching note from 'notes' into another category."
          },
          category: {
            type: "string",
            enum: ["pinned", "current_goals", "completed_goals", "projects", "facts", "preferences", "notes"],
            description: "Which memory category to act on. Required for save, update, and delete; optional for recall/list. 'pinned' holds critical facts injected every turn."
          },
          content: {
            type: "string",
            description: "The memory text. Required for save (new text) and update (replacement text). For delete, provide the exact text of the entry to remove."
          },
          query: {
            type: "string",
            description: "Keywords to search for when action is 'recall', or a substring locating the entry to update, delete, or promote."
          },
          limit: {
            type: "number",
            description: "Maximum number of results to return (default 5)."
          }
        },
        required: ["action"]
      }
    }
  },

  // ==========================================
  // 👁️ CATEGORY 6: Vision & Screen
  // ==========================================
  {
    type: "function",
    function: {
      name: "screen_capture",
      description: "Take a screenshot of the screen. Defaults to the active window; set target 'full' for the whole desktop. Saves a PNG to a temp path and returns it. Use as the first step when you need to see what is on screen, then feed the path to ocr_screen (for exact text) or image_understand (for a described analysis).",
      parameters: {
        type: "object",
        properties: {
          target: {
            type: "string",
            enum: ["window", "full"],
            description: "'window' captures the active window, 'full' captures the whole desktop. Default 'window'."
          },
          path: {
            type: "string",
            description: "Optional output path for the PNG. Omit to use an auto temp path."
          }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "ocr_screen",
      description: "Read exact text from the screen using local tesseract OCR (free, private, never leaves the machine). If no path is given it captures the active window first. Use this as the default way to read code, error messages, terminal output, docs, or any on-screen text. Returns the extracted text.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Optional path to a PNG to OCR. Omit to auto-capture the active window."
          },
          target: {
            type: "string",
            enum: ["window", "full"],
            description: "Which area to capture if path is omitted. Default 'window'."
          }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "image_understand",
      description: "Send a screenshot to a vision AI model for a detailed description and analysis. If no path is given it captures the active window first. Use when you need to UNDERSTAND an image beyond text: describe what is on screen, judge a UI or layout, or check a web page being tested for errors, broken UI, or visual problems (the vision model is explicitly instructed to scan for error overlays, blank screens, broken layouts, 404/500 pages, frozen loaders, etc). Pass a targeted prompt for best results. NOTE: this sends the image to a third-party vision API, so confirm with Raghav before reading sensitive or private on-screen content.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Optional path to a PNG to analyze. Omit to auto-capture the active window."
          },
          target: {
            type: "string",
            enum: ["window", "full"],
            description: "Which area to capture if path is omitted. Default 'window'."
          },
          prompt: {
            type: "string",
            description: "Optional custom instruction for the vision model describing exactly what to look for, e.g. 'Check this webpage for layout errors'."
          }
        }
      }
    }
  },
  // {
  //   type: "function",
  //   function: {
  //     name: "fetch_webpage_content",
  //     description: "Fetch and read raw text or documentation directly from a specific URL.",
  //     parameters: {
  //       type: "object",
  //       properties: {
  //         url: {
  //           type: "string",
  //           description: "The full HTTP/HTTPS URL to scrape."
  //         }
  //       },
  //       required: ["url"]
  //     }
  //   }
  // },
  // {
  //   type: "function",
  //   function: {
  //     name: "send_message",
  //     description: "Dispatch instant messages to external messaging services like Telegram, Discord, or WhatsApp.",
  //     parameters: {
  //       type: "object",
  //       properties: {
  //         platform: {
  //           type: "string",
  //           enum: ["telegram", "discord", "whatsapp"],
  //           description: "Destination platform."
  //         },
  //         recipient: {
  //           type: "string",
  //           description: "Channel ID, user ID, or phone number."
  //         },
  //         text: {
  //           type: "string",
  //           description: "Message body."
  //         }
  //       },
  //       required: ["platform", "text"]
  //     }
  //   }
  // },

  // ==========================================
  // 🎵 CATEGORY 5: Media & Audio Control
  // ==========================================
  // {
  //   type: "function",
  //   function: {
  //     name: "media_control",
  //     description: "Control background media playback (Spotify, YouTube, VLC, browser audio).",
  //     parameters: {
  //       type: "object",
  //       properties: {
  //         action: {
  //           type: "string",
  //           enum: ["play_pause", "next", "previous", "stop"],
  //           description: "Playback navigation command."
  //         }
  //       },
  //       required: ["action"]
  //     }
  //   }
  // },

  // {
  //   type: "function",
  //   function: {
  //     name: "screen_recorder",
  //     description: "Start or stop video recording of the primary screen.",
  //     parameters: {
  //       type: "object",
  //       properties: {
  //         action: {
  //           type: "string",
  //           enum: ["start", "stop"],
  //           description: "Start or terminate active recording."
  //         },
  //         duration_seconds: {
  //           type: "number",
  //           description: "Optional auto-stop duration in seconds."
  //         }
  //       },
  //       required: ["action"]
  //     }
  //   }
  // },

  // ==========================================
  // 🔒 CATEGORY 6: Security & Protocol
  // ==========================================
  // {
  //   type: "function",
  //   function: {
  //     name: "lock_down_system",
  //     description: "Initiate 'Clean Slate Protocol': lock user session immediately, mute output speakers, and blank display screens.",
  //     parameters: {
  //       type: "object",
  //       properties: {}
  //     }
  //   }
  // },
  // {
  //   type: "function",
  //   function: {
  //     name: "audio_source_switcher",
  //     description: "Switch default system audio output destination between available sound sinks (Headphones, Bluetooth, Speakers).",
  //     parameters: {
  //       type: "object",
  //       properties: {
  //         target_device: {
  //           type: "string",
  //           enum: ["headphones", "speakers", "bluetooth", "hdmi"],
  //           description: "Target audio sink output device."
  //         }
  //       },
  //       required: ["target_device"]
  //     }
  //   }
  // },
  // {
  //   type: "function",
  //   function: {
  //     name: "timer_alarm_manager",
  //     description: "Set relative timers or absolute alarms that trigger audio notifications when elapsed.",
  //     parameters: {
  //       type: "object",
  //       properties: {
  //         action: {
  //           type: "string",
  //           enum: ["set_timer", "cancel_timer"],
  //           description: "Timer operation."
  //         },
  //         seconds: {
  //           type: "number",
  //           description: "Timer duration in seconds."
  //         },
  //         label: {
  //           type: "string",
  //           description: "Optional task identifier for the timer."
  //         }
  //       },
  //       required: ["action"]
  //     }
  //   }
  // }
];

export function toolsSchema(){
    return schema
}