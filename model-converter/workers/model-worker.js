import { load, sample } from '../model-io.js';
import { convert, encode } from '../converter.js';
import { simplify } from '../compressor.js';

const progress = (message) => postMessage({ message });
self.onmessage = async ({ data }) => {
  try {
    const { op, parts, options } = data;
    let result;
    if (op === 'read') result = await load(data.file, data.files, options);
    if (op === 'sample') {
      const example = await sample();
      result = { parts: example, bytes: await encode(example, 'stl'), unit: 'mm' };
    }
    if (op === 'convert') result = { bytes: await convert(parts, options, progress) };
    if (op === 'compress') {
      result = await simplify(parts, options, progress);
      if (!result.unsafe) {
        progress('正在编码压缩结果…');
        result.bytes = await encode(result.parts, options.format, options.unit);
      }
    }
    const transfers = result.parts?.flatMap((a) => [a.p.buffer, a.i.buffer]) || [];
    if (result.bytes) transfers.push(result.bytes.buffer);
    postMessage({ result }, transfers);
  } catch (err) {
    postMessage({ error: err?.message || '解析或编码失败，请检查模型格式和内存。' });
  }
};
