import { Tier, type ParsedRule } from './types.js'

/**
 * Hardcoded security defaults — Level 0 in the hierarchy.
 * These patterns are ALWAYS active and CANNOT be overridden by any config file.
 */

const BAN_PATTERNS = [
  '*.pem',
  '*.key',
  '*.p12',
  '*.pfx',
  '*.jks',
  '*.keystore',
  'id_rsa',
  'id_rsa.*',
  'id_ed25519',
  'id_ed25519.*',
  'id_ecdsa',
  'id_ecdsa.*',
  'id_dsa',
  'id_dsa.*',
]

const EXCLUDE_PATTERNS = [
  '.ssh/',
  '.ssh/**',
  '.gnupg/',
  '.gnupg/**',
]

export function getDefaultBanPatterns(): string[] {
  return [...BAN_PATTERNS]
}

export function getDefaultExcludePatterns(): string[] {
  return [...EXCLUDE_PATTERNS]
}

export function getDefaultRules(): ParsedRule[] {
  const rules: ParsedRule[] = []

  for (const pattern of BAN_PATTERNS) {
    rules.push({
      pattern,
      tier: Tier.BAN,
      negated: false,
      source: 'hardcoded:defaults',
    })
  }

  for (const pattern of EXCLUDE_PATTERNS) {
    rules.push({
      pattern,
      tier: Tier.EXCLUDE,
      negated: false,
      source: 'hardcoded:defaults',
    })
  }

  return rules
}
