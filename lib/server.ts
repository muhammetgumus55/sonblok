// Server only. Never import this from a 'use client' file.
// RPC_URL (no NEXT_PUBLIC_ prefix, so Next never ships it to the browser) may hold a private
// Alchemy or similar URL. It goes first; the public list from lib/sonblok follows as fallback.
import { createPublicClient, fallback, http } from 'viem'
import { chain } from './sonblok'

const PRIVATE = (process.env.RPC_URL || '').split(',').map(u => u.trim()).filter(Boolean)
const PUBLIC = [...chain.rpcUrls.default.http]
const URLS = [...PRIVATE, ...PUBLIC.filter(u => !PRIVATE.includes(u))]

export const serverTransport = () => fallback(URLS.map(u => http(u, { retryCount: 1, timeout: 8000 })))
export const serverPub = createPublicClient({ chain, transport: serverTransport(), pollingInterval: 500, cacheTime: 0 })
