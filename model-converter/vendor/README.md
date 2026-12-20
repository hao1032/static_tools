# 本地运行依赖

这些文件来自下面列出的 npm 包，部署站点无需安装依赖或运行打包命令。每个库可单独替换。更新后请运行上级目录中的测试，并用浏览器实际验证 Worker 和 WASM 加载。

| 依赖 | 本地文件和处理方式 | 许可 |
| --- | --- | --- |
| three 0.160.0 | three.js，包含 OrbitControls 和 OBJ、PLY、STL、glTF 加载器 | three.LICENSE |
| fflate 0.8.4 | esm/browser.js 保存为 fflate.js | fflate.LICENSE |
| meshoptimizer 1.3.0 | meshopt_simplifier.js，内含 WASM | LICENSE.md |
| @3mfconsortium/lib3mf 2.5.0-fix.2 | build/lib3mf.mjs 和 build/lib3mf.wasm | lib3mf.LICENSE |
| occt-import-js 0.0.23 | dist/occt-import-js.js 及同名 WASM，JS 末尾追加 ES 模块默认导出 | license.occt-import-js.txt、license.occt.txt |

CAD 读取使用 Open CASCADE Technology。可从 [occt-import-js 对应版本源码](https://github.com/kovacsv/occt-import-js/tree/c2148e54b456b571238d35cac037d304053d64b2) 获取构建脚本及对应 OCCT 子模块版本。WASM 保持发行包原样，页面通过动态导入加载。替换 JS 文件时请在末尾另起一行保留 `export default occtimportjs;`。

Three.js 的单文件 ESM 包通过 esbuild 0.28.2 的 `--bundle --format=esm --minify` 选项生成，入口如下。

```js
export * from 'three';
export { OrbitControls } from 'three/addons/controls/OrbitControls.js';
export { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
export { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
export { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export { STLLoader } from 'three/addons/loaders/STLLoader.js';
```