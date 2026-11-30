import { expect, it, vi } from 'vitest'

const updater = vi.hoisted(() => ({ check: vi.fn(), ask: vi.fn(async() => false), message: vi.fn() }))
vi.mock('@tauri-apps/plugin-updater', () => ({ check: updater.check }))
vi.mock('@tauri-apps/plugin-dialog', () => ({ ask: updater.ask, message: updater.message }))

it('recognizes a newer patch release when the current version includes a build number', async() => {
    updater.check.mockResolvedValue({ currentVersion: '0.6.3+1', version: '0.6.4' })
    const { check_update } = await import('../src/notif/update')
    await check_update(false)
    expect(updater.ask).toHaveBeenCalledOnce()
})
