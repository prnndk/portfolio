# AI models used in the browser

Served as hashed build assets, loaded only when a visitor starts the tool. Nothing is uploaded.

| File           | Used by        | Source                                                                                                                                                                | License                                      |
| -------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `realesr.onnx` | Image Enhancer | `realesr-general-x4v3.pth` from [xinntao/Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) v0.2.5.0, exported to ONNX (opset 17) without other changes             | BSD-3-Clause, Copyright (c) 2021 Xintao Wang |
| `lama.onnx`    | Photo Healing  | `lama_int4_int8_r4.onnx` from [othytenk/lama-int4-int8](https://huggingface.co/othytenk/lama-int4-int8), a quantized copy of [LaMa](https://github.com/advimman/lama) | Apache-2.0                                   |

`lama.onnx` needs the session option `disable_quant_qdq` and onnxruntime-web 1.30 or newer.
SHA-256 of `lama.onnx`: `4e3b78a253eb4abf21896811c928ffa91214b916e5d6ced24cecdd7999b4aaa1`
