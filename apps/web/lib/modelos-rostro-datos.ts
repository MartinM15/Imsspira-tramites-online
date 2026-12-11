// Modelos de reconocimiento facial de OpenCV Zoo (https://github.com/opencv/opencv_zoo). NO son de InsightFace.
// Se guardan en el bucket privado "modelos" y se verifican por huella SHA-256 antes de usarse.
export const MODELOS_ROSTRO = {
  yunet: {
    archivo: "face_detection_yunet_2023mar.onnx",
    sha256: "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4",
    origen: "https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx",
    licencia: "MIT",
  },
  sface: {
    archivo: "face_recognition_sface_2021dec.onnx",
    sha256: "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79",
    origen: "https://github.com/opencv/opencv_zoo/raw/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx",
    licencia: "Apache-2.0",
  },
} as const;
