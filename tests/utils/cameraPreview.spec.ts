import { drawCameraPreview } from "../../src/utils/cameraPreview";

// Dec 24: the live view of the QR scanner, drawn frame by frame
describe("drawCameraPreview", () => {
    const setup = (width = 720, height = 1280) => {
        let frame: (() => void) | undefined;
        const video = {
            videoWidth: width,
            videoHeight: height,
            style: { transform: "scaleX(1)" },
            requestVideoFrameCallback: (callback: () => void) => {
                frame = callback;
                return 1;
            },
        };
        const drawImage = vi.fn();
        const canvas = {
            width: 300,
            height: 150,
            style: { transform: "" },
            getContext: () => ({ drawImage }),
        };
        const stop = drawCameraPreview(
            video as unknown as HTMLVideoElement,
            canvas as unknown as HTMLCanvasElement,
        );
        const nextFrame = () => {
            const callback = frame;
            frame = undefined;
            callback?.();
        };
        return { video, canvas, drawImage, stop, nextFrame };
    };

    test("copies every frame at the camera's own size", () => {
        const { video, canvas, drawImage, nextFrame } = setup();
        expect(drawImage).not.toHaveBeenCalled();

        nextFrame();
        nextFrame();

        expect(drawImage).toHaveBeenCalledTimes(2);
        expect(drawImage).toHaveBeenCalledWith(video, 0, 0, 720, 1280);
        expect([canvas.width, canvas.height]).toEqual([720, 1280]);
    });

    test("follows a turned phone and a mirrored front camera", () => {
        const { video, canvas, nextFrame } = setup();
        nextFrame();
        video.videoWidth = 1280;
        video.videoHeight = 720;
        video.style.transform = "scaleX(-1)";
        nextFrame();

        expect([canvas.width, canvas.height]).toEqual([1280, 720]);
        expect(canvas.style.transform).toEqual("scaleX(-1)");
    });

    test("waits while the camera has no picture yet", () => {
        const { video, drawImage, nextFrame } = setup(0, 0);
        nextFrame();
        expect(drawImage).not.toHaveBeenCalled();

        video.videoWidth = 720;
        video.videoHeight = 1280;
        nextFrame();
        expect(drawImage).toHaveBeenCalledTimes(1);
    });

    test("draws nothing more once stopped", () => {
        const { drawImage, stop, nextFrame } = setup();
        nextFrame();
        stop();
        nextFrame();
        nextFrame();
        expect(drawImage).toHaveBeenCalledTimes(1);
    });

    test("does nothing without a canvas to draw on", () => {
        const canvas = { getContext: () => null };
        const stop = drawCameraPreview(
            {} as HTMLVideoElement,
            canvas as unknown as HTMLCanvasElement,
        );
        expect(stop).not.toThrow();
    });
});
