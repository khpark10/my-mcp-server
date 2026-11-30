import { createMcpHandler } from 'mcp-handler'
import { configureServer } from '../../../src/server'

const handler = createMcpHandler(configureServer, {
    serverInfo: {
        name: 'typescript-mcp-server',
        version: '1.0.0'
    },
    maxSubscriptions: 0
})

export const runtime = 'nodejs'
export const maxDuration = 90

export { handler as GET, handler as POST }
