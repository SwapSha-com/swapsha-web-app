/**
 * Dec 24 (the operator, 3.13.0:49 on an iPhone): the scanner read QR codes
 * while its camera picture stayed blank. The scanner reads each frame by
 * copying the video onto a canvas, so the frames arrive; it is only the
 * browser's own drawing of the video that shows nothing. The live view is
 * therefore drawn the way the scanner reads: each frame copied from the
 * video onto a canvas laid over it.
 *
 * Returns a function that ends the drawing.
 */
export const drawCameraPreview = (
    video: HTMLVideoElement,
    canvas: HTMLCanvasElement,
): (() => void) => {
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) {
        return () => undefined;
    }

    let stopped = false;
    const next = () => {
        if (stopped) {
            return;
        }
        // One call for each new frame where the browser has it
        if ("requestVideoFrameCallback" in video) {
            video.requestVideoFrameCallback(draw);
        } else {
            requestAnimationFrame(draw);
        }
    };

    const draw = () => {
        if (stopped) {
            return;
        }
        const { videoWidth: width, videoHeight: height } = video;
        if (width > 0 && height > 0) {
            // Setting a canvas's size clears it: only when it changes, as
            // when the phone is turned
            if (canvas.width !== width || canvas.height !== height) {
                canvas.width = width;
                canvas.height = height;
            }
            // The scanner mirrors the picture of a front camera
            canvas.style.transform = video.style.transform;
            context.drawImage(video, 0, 0, width, height);
        }
        next();
    };

    next();
    return () => {
        stopped = true;
    };
};
