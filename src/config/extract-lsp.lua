-- extract-lsp.lua
-- Extracts LSP server configurations from Neovim's lspconfig plugin.
-- Designed to run headless: nvim --headless -l extract-lsp.lua
--
-- Outputs JSON to stdout in ClaudeLspConfig format:
-- { "servers": { "<language>": { "command": "...", ... } } }

local ok, lspconfig = pcall(require, "lspconfig")
if not ok then
  io.stdout:write(vim.json.encode({
    error = "lspconfig not available",
    servers = {},
  }))
  vim.cmd("qall!")
  return
end

local configs = require("lspconfig.configs")
local servers = {}

for name, config_def in pairs(configs) do
  -- Access the resolved config (may be lazy-loaded)
  local config = type(config_def) == "table" and config_def or nil
  if config then
    -- Get the default config from lspconfig's built-in definitions
    local default_config = {}
    local has_default, def = pcall(function()
      return require("lspconfig.configs." .. name)
    end)
    if has_default and type(def) == "table" and def.default_config then
      default_config = def.default_config
    end

    -- Try to get the user-configured setup options
    local manager = config.manager
    local user_config = (manager and manager.config) or {}

    -- Merge: user config overrides defaults
    local cmd = user_config.cmd or default_config.cmd
    local filetypes = user_config.filetypes or default_config.filetypes
    local root_dir_patterns = user_config.root_dir
    local init_options = user_config.init_options or default_config.init_options

    -- Only include servers that have been set up (have a manager) or have cmd configured
    if manager or (cmd and #cmd > 0) then
      local entry = {}

      if cmd and type(cmd) == "table" and #cmd > 0 then
        entry.command = cmd[1]
        if #cmd > 1 then
          entry.args = {}
          for i = 2, #cmd do
            table.insert(entry.args, cmd[i])
          end
        end
      end

      if filetypes and type(filetypes) == "table" and #filetypes > 0 then
        entry.filetypes = filetypes
      end

      -- Extract root patterns from root_dir configuration
      -- lspconfig uses root_pattern() which returns a function, so we check
      -- for common pattern sources
      if default_config.root_markers and type(default_config.root_markers) == "table" then
        entry.rootPatterns = default_config.root_markers
      end

      if init_options and type(init_options) == "table" and next(init_options) then
        entry.initializationOptions = init_options
      end

      -- Use the first filetype as the language key, or the server name
      local lang_key = (filetypes and #filetypes > 0) and filetypes[1] or name
      -- If a server for this language already exists, use the server name instead
      if servers[lang_key] then
        lang_key = name
      end

      if entry.command then
        servers[lang_key] = entry
      end
    end
  end
end

io.stdout:write(vim.json.encode({ servers = servers }))
vim.cmd("qall!")
