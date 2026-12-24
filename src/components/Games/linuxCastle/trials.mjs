// One seal trial per stop. Each question is answered by that stop's own plaque.
// The first option is the right one; the panel shows them in a fixed shuffled order.
const questions = {
    town: ['Where do shells and daemons run?', [
        'In user mode, asking the kernel for services',
        'Inside the kernel, with full hardware access',
        'In the bootloader, before the kernel starts',
    ], 'Processes such as shells and daemons run in user mode. A C library such as glibc wraps many of their kernel requests.'],
    gate: ['What happens when a program makes a system call?', [
        'The CPU enters kernel mode and dispatches the call by its number',
        'The program jumps straight into any kernel function it chooses',
        'A daemon collects the request and answers it later',
    ], 'A system call switches the CPU into kernel mode and dispatches by an ABI-specific number. The handler checks its arguments before it returns.'],
    scheduler: ['In newer Linux 6.x kernels, how does the fair class pick the next task?', [
        'EEVDF: the earliest virtual deadline among eligible tasks',
        'Round robin through every task, ignoring priority',
        'Alphabetical order of the program names',
    ], 'Since 6.6 the fair class uses EEVDF, choosing the eligible task with the earliest virtual deadline.'],
    process: ['What does fork create?', [
        'A child task with its own task record and copy-on-write memory',
        'A thread that writes straight into its parent\'s private pages',
        'A new kernel module loaded at runtime',
    ], 'Fork creates a child with a new task_struct and copy-on-write mappings for ordinary private memory.'],
    memory: ['What do page tables describe?', [
        'How virtual addresses map to physical memory',
        'Which files live in which directories',
        'The order in which tasks will run',
    ], 'Page tables hold the virtual-to-physical mappings of an address space.'],
    ipc: ['Two processes map the same shared pages. What else do they need?', [
        'Synchronization, such as a futex-based lock',
        'Nothing, because the kernel orders every write for them',
        'A separate pipe for every byte they share',
    ], 'Shared memory still needs synchronization. Futexes let threads wait and wake through the kernel when a lock is contended.'],
    vfs: ['In the Virtual File System, what does an inode represent?', [
        'A filesystem object, such as a file or a directory',
        'One name inside a path',
        'One open instance of a file',
    ], 'Inodes represent filesystem objects. Dentries represent names, and file objects represent open instances.'],
    security: ['What do Linux capabilities do?', [
        'Split superuser power into separately checked privileges',
        'Encrypt every file written to disk',
        'Limit how much CPU time a task may use',
    ], 'Capabilities divide traditional superuser privileges into powers that are checked one at a time, such as CAP_NET_BIND_SERVICE.'],
    block: ['Which layer sends storage requests to block device drivers?', [
        'The block multi-queue layer, blk-mq',
        'The vDSO public window',
        'The procfs mirror',
    ], 'blk-mq takes requests to block device drivers. Pseudo-filesystems such as procfs do not use this path.'],
    crypto: ['How is a hash different from a cipher?', [
        'A hash has no decryption operation',
        'A hash can be reversed with the right key',
        'They are the same thing under two names',
    ], 'Encryption can be undone with the key. A hash serves a different purpose and has no decryption operation.'],
    drivers: ['In the kernel driver model, what matches devices to drivers?', [
        'Buses',
        'The process scheduler',
        'The page cache',
    ], 'The driver model describes devices, buses and drivers as separate objects, and buses match devices to drivers.'],
    network: ['Which is true of TCP and UDP?', [
        'TCP gives a reliable ordered stream; UDP sends datagrams without promising delivery',
        'UDP guarantees delivery and order; TCP does not',
        'Both are filesystems mounted under /net',
    ], 'TCP offers a reliable ordered byte stream. UDP sends individual datagrams without promising delivery.'],
    irq: ['What does a hard IRQ handler usually do?', [
        'The urgent part now, arranging the rest as deferred work',
        'All of the work, however long, before returning',
        'Nothing, since interrupts wait until the next boot',
    ], 'A hard IRQ handler does urgent work and can arrange softirqs, threaded IRQs or workqueues for the rest.'],
    time: ['What does a clocksource provide?', [
        'A timeline that keeps counting forward',
        'Interrupts at programmed times',
        'A list of scheduled cron jobs',
    ], 'A clocksource provides the timeline. Clock-event devices are the ones that raise interrupts at programmed times.'],
    power: ['How does runtime power management differ from system suspend?', [
        'It can idle one device while the system keeps running',
        'It switches the whole machine off',
        'It only works while the kernel is booting',
    ], 'System suspend pauses user space and the whole platform. Runtime PM idles individual devices while the system runs.'],
    modules: ['What can a loadable kernel module do?', [
        'Extend the running kernel, for example with a driver',
        'Run as an unprivileged user process',
        'Replace the bootloader at runtime',
    ], 'Modules extend a configured kernel at runtime and run in kernel mode, which is why systems may require signatures.'],
    arch: ['What does the code under arch/ handle?', [
        'Machine-dependent boot, entry and exception details',
        'Shell commands and user scripts',
        'Network routing policy',
    ], 'Architecture code implements machine-dependent boot, entry, exception and memory-management details for common code to use.'],
    boot: ['What becomes PID 1?', [
        'A user-space init program that the kernel executes',
        'The bootloader that loaded the kernel',
        'The first device driver to probe',
    ], 'The kernel creates the task that becomes PID 1 and executes a user-space init program in it, possibly from an initramfs.'],
}

function order(id) {
    let seed = [...id].reduce((total, letter) => total * 31 + letter.charCodeAt(0), 7) >>> 0
    const indices = [0, 1, 2]
    for (let i = indices.length - 1; i > 0; i--) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        const j = seed % (i + 1)
        ;[indices[i], indices[j]] = [indices[j], indices[i]]
    }
    return indices
}

export const trials = Object.fromEntries(Object.entries(questions).map(([id, [question, options, why]]) => {
    const shuffled = order(id)
    return [id, {
        question,
        options: shuffled.map(index => options[index]),
        answer: shuffled.indexOf(0),
        why,
    }]
}))

const storageKey = 'linuxCastle.progress.v1'

export function loadProgress() {
    try {
        const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}')
        return {
            visited: Array.isArray(saved.visited) ? saved.visited.filter(id => typeof id === 'string') : [],
            seals: saved.seals && typeof saved.seals === 'object' ? saved.seals : {},
        }
    } catch {
        return { visited: [], seals: {} }
    }
}

export function saveProgress(visited, seals) {
    try {
        localStorage.setItem(storageKey, JSON.stringify({ visited: [...visited], seals }))
    } catch {
        // Private browsing can refuse storage; progress then lasts for this visit.
    }
}

export function clearProgress() {
    try {
        localStorage.removeItem(storageKey)
    } catch {
        // Nothing saved.
    }
}
