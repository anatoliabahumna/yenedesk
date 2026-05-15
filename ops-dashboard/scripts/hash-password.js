import { hashPassword } from '../server/auth.js'

const password = process.argv[2]

if (!password || password.length < 14) {
  console.error('Usage: npm run auth:hash -- "a-long-unique-password"')
  console.error('Password must be at least 14 characters.')
  process.exit(1)
}

console.log(await hashPassword(password))
