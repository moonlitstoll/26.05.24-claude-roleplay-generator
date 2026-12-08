export interface MergeOptions {
    /** Silence between two lines, in seconds. */
    gap?: number;
    /** Silence after the last line, in seconds. */
    tail?: number;
}

/**
 * Where each line sits in the merged file. `end` is where the voice stops, not where the silence after it
 * stops: a line repeated with the screen off is noticed a quarter second late at worst, and the silence
 * after it keeps the next line's first sound from leaking out.
 */
export function buildTimeline(durations: number[], gap = 0): { start: number; end: number; index: number }[] {
    let offset = 0;
    return durations.map((duration, index) => {
        const segment = { start: offset, end: offset + duration, index };
        offset += duration + gap;
        return segment;
    });
}

export const mergeAudioToWav = async (
    blobs: Blob[],
    { gap = 0, tail = 0 }: MergeOptions = {},
): Promise<{ blob: Blob, duration: number, timeline: { start: number, end: number, index: number }[] }> => {
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    const audioBuffers: AudioBuffer[] = [];

    // 1. Decode all blobs to AudioBuffers
    try {
        for (let i = 0; i < blobs.length; i++) {
            const arrayBuffer = await blobs[i].arrayBuffer();
            audioBuffers.push(await audioContext.decodeAudioData(arrayBuffer));
        }
    } finally {
        audioContext.close().catch(() => {});
    }

    const numberOfChannels = audioBuffers[0]?.numberOfChannels || 2;
    const sampleRate = audioBuffers[0]?.sampleRate || 44100;
    const gapFrames = Math.round(gap * sampleRate);
    const tailFrames = Math.round(tail * sampleRate);
    // The timeline counts whole frames, so it matches the file exactly.
    const timeline = buildTimeline(audioBuffers.map(b => b.length / sampleRate), gapFrames / sampleRate);

    // 2. Calculate Total Length (silence included)
    const voiceFrames = audioBuffers.reduce((acc, buf) => acc + buf.length, 0);
    const totalLength = voiceFrames + gapFrames * Math.max(0, audioBuffers.length - 1) + tailFrames;

    // 3. Create Output Buffer: 16-bit PCM WAV, interleaved by hand
    const buffer = new ArrayBuffer(44 + totalLength * numberOfChannels * 2);
    const view = new DataView(buffer);

    const writeString = (view: DataView, offset: number, string: string) => {
        for (let i = 0; i < string.length; i++) {
            view.setUint8(offset + i, string.charCodeAt(i));
        }
    };

    // RIFF Chunk Descriptor
    writeString(view, 0, 'RIFF');
    view.setUint32(4, 36 + totalLength * numberOfChannels * 2, true); // File size - 8
    writeString(view, 8, 'WAVE');

    // fmt Sub-chunk
    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
    view.setUint16(20, 1, true); // AudioFormat (1 = PCM)
    view.setUint16(22, numberOfChannels, true); // NumChannels
    view.setUint32(24, sampleRate, true); // SampleRate
    view.setUint32(28, sampleRate * numberOfChannels * 2, true); // ByteRate
    view.setUint16(32, numberOfChannels * 2, true); // BlockAlign
    view.setUint16(34, 16, true); // BitsPerSample

    // data Sub-chunk
    writeString(view, 36, 'data');
    view.setUint32(40, totalLength * numberOfChannels * 2, true); // Subchunk2Size

    // 4. Interleave and Write Samples. A new ArrayBuffer is all zeros, so silence is just skipped over.
    let offset = 44;
    audioBuffers.forEach((buf, n) => {
        const channels = Array.from({ length: numberOfChannels }, (_, c) => buf.getChannelData(Math.min(c, buf.numberOfChannels - 1)));
        for (let i = 0; i < buf.length; i++) {
            for (let channel = 0; channel < numberOfChannels; channel++) {
                // Clamp and scale to 16-bit
                const s = Math.max(-1, Math.min(1, channels[channel][i]));
                view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
                offset += 2;
            }
        }
        if (n < audioBuffers.length - 1) offset += gapFrames * numberOfChannels * 2;
    });

    const wavBlob = new Blob([view], { type: 'audio/wav' });
    return { blob: wavBlob, duration: totalLength / sampleRate, timeline };
};
