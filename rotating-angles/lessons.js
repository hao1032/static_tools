// 平分后可能出现半度，图形、算式和提示始终保留一位小数。
const halfDeg = value => value.toFixed(1) + '°';

// 角度序列是动画经过的 ∠BOC 各个位置，最后一项为讲解时的定格位置。
const chapters = [
  [
    {
      title: '先看哪儿能动',
      path: [10, 78, 10], focus: 'paper',
      text: '把 O 想成一颗图钉。灰色的 OA 和 OB 固定不动，绿色的三角形纸板可以绕 O 转动。',
      math: '大角 ∠AOB = 150°<br><b class="green">纸板的角 ∠COD = 60°</b>',
      tip: '点“播放动画”，盯住 C 和 D。它们一起转，纸板的两条边张开的大小始终一样。',
      caption: '拖动绿色纸板，试试它能转多远'
    },
    {
      title: '平分，就是分成一样大',
      path: [10, 50], focus: 'm',
      text: '读 ∠AOC 时，先找中间的字母 O，它是角的顶点。再找 OA 和 OC。<b class="blue">蓝线 OM</b> 正好在这两条边的正中间。',
      math: ({c, m}) => `∠AOC = 150° − ${c}° = ${150-c}°<br><b class="blue">∠AOM = ∠MOC = ${halfDeg(150-m)}</b>`,
      tip: '动画结束时，OC 从 OB 转过了 50°。剩下的 100° 平均分成两份，每份就是 50°。',
      caption: '看蓝色的两段弧，它们各占一半'
    },
    {
      title: '再找另一条角平分线',
      path: [50, 20], focus: 'n',
      text: '这次从 OB 看向 OD。先经过 ∠BOC，再经过纸板的 60°。<b class="purple">紫线 ON</b> 把这个角平均分成两份。',
      math: ({c, d, n}) => `∠BOD = ${c}° + 60° = ${d}°<br><b class="purple">∠BON = ∠NOD = ${halfDeg(n)}</b>`,
      tip: '记住两对关系就够了。OM 分的是 ∠AOC，ON 分的是 ∠BOD。',
      caption: '纸板动了，平分线也跟着动'
    }
  ],
  [
    {
      title: '把 OC 转到 OB 上',
      path: [40, 0], focus: 'paper',
      text: '第 1 问要找蓝线和紫线之间的角。先按图 1 摆好纸板。OC 与 OB 重合，就是从 O 出发，朝着同一个方向。',
      math: ({c, d}) => c === 0 ? '∠AOC = ∠AOB = 150°<br>∠BOD = ∠COD = 60°' :
        `∠AOC = 150° − ${c}° = ${150-c}°<br>∠BOD = ${c}° + 60° = ${d}°`,
      tip: 'C 和 B 可以离 O 一近一远。只要两条射线重合，∠BOC 就是 0°。',
      caption: '图 1　OC 与 OB 重合'
    },
    {
      title: '左边的一半是多少？',
      path: [0], focus: 'm',
      text: '从 OA 到 OC 一共是 150°。蓝线 OM 把这个角分成两个一样大的角。我们先留下靠 OA 的这一半。',
      math: '<b class="blue">∠AOM</b> = ∠AOC ÷ 2<br>= 150° ÷ 2 = <b class="blue">75°</b>',
      tip: '沿着蓝色弧线，从 A 这边走到 M 停下。这一段就是 75°。',
      caption: '蓝线 OM 平分 150°'
    },
    {
      title: '右边也取一半',
      path: [0], focus: 'n',
      text: '看右边，OB 和 OC 重合，∠BOD 就是三角形纸板的 60°。紫线 ON 平分这个角。',
      math: '<b class="purple">∠BON</b> = ∠BOD ÷ 2<br>= 60° ÷ 2 = <b class="purple">30°</b>',
      tip: '算之前，先用手指指出 ON 平分的是哪个角。分的角不同，得到的度数也不同。',
      caption: '紫线 ON 平分 60°'
    },
    {
      title: '去掉两边，留下中间',
      path: [0], focus: 'parts',
      text: '从 OA 扫到 OB，依次是 <b class="blue">∠AOM</b>、<b class="orange">∠MON</b>、<b class="purple">∠NOB</b>。三块拼在一起正好是 150°。',
      math: '∠MON = 150° − <b class="blue">75°</b> − <b class="purple">30°</b><br>= <b class="orange">45°</b>',
      tip: '反过来验算一下，75° + 45° + 30° 恰好等于 150°。',
      caption: '图 1　橙色的角就是第 1 问的答案'
    }
  ],
  [
    {
      title: '纸板动了，夹角呢？',
      path: [0, 90, 40], focus: 'parts',
      text: '第 2 问允许纸板转动。盯住橙色部分，看看蓝线和紫线在转动时，有没有互相靠近或远离。',
      math: '∠MON = 150° − (∠AOM + ∠BON)',
      tip: '看起来一直是 45°。怎样证明每个位置都一样？先看看被减掉的两个角加起来有多大。',
      caption: '看两边的数字一增一减，中间是多少？'
    },
    {
      title: '哪一块算了两次？',
      path: [40, 12, 70, 36], focus: 'overlap',
      text: '把两个角摊成两条色带。蓝色从 A 到 C，紫色从 B 到 D。它们合起来盖满了 150°，还有绿色的 D 到 C 被盖了两次。',
      math: '∠AOC + ∠BOD<br>= 150° + 60° = <b>210°</b>',
      tip: '两条色带各算了一次纸板的角，所以比整个大角多出一个 60°。',
      caption: '蓝弧和紫弧都经过绿色纸板的 60°'
    },
    {
      title: '各取一半，再加起来',
      path: [36, 66, 20], focus: 'halves',
      text: '∠AOM 是蓝色大角的一半，∠BON 是紫色大角的一半。两个数各除以 2 再相加，等于先加起来再除以 2。',
      math: '∠AOM + ∠BON<br>= (∠AOC + ∠BOD) ÷ 2<br>= 210° ÷ 2 = <b>105°</b>',
      tip: '动画结束时，130° 的一半是 65°，80° 的一半是 40°，加起来就是 105°。',
      caption: '两侧的角合起来总是 105°'
    },
    {
      title: '中间的角始终不变',
      path: [20, 90, 0, 44], focus: 'parts',
      text: '整个大角永远是 150°。无论纸板转到哪里，要去掉的两部分合起来都是 105°。剩下的角当然也就固定了。',
      math: '∠MON = 150° − 105°<br>= <b class="orange">45°</b>',
      tip: '这就证明了第 2 问。下一问可以直接用 45°，不用重新算。',
      caption: '两条角平分线一起转，夹角一直是 45°'
    }
  ],
  [
    {
      title: '先把五分之一算出来',
      path: [30, 12], focus: 'target',
      text: '第 3 问说 ∠DOM 是 ∠MON 的五分之一。把 45° 平均分成 5 份，取其中 1 份。',
      math: ({dom}) => `目标是 45° ÷ 5 = <b class="red">9°</b><br>图中 ∠DOM = <b class="red">${halfDeg(dom)}</b>`,
      tip: '要找的是 ∠AOD。现在知道 OD 和 OM 相差 9°，但还不知道谁更靠近 OA。',
      caption: '橙色的角分成 5 份，红色小角占 1 份'
    },
    {
      title: '注意，OM 会越过 OD',
      path: [12, 30, 48, 30], focus: 'cross',
      text: '看蓝线 OM 和绿边 OD。它们先重合，再分开。重合时夹角为 0°，往两边转，都可能相差 9°。',
      math: 'OM 在纸板外，∠MOC 比 60° 大<br>OM 在纸板内，∠MOC 比 60° 小',
      tip: '为什么先算 ∠MOC？因为它正好是 ∠AOC 的一半。把它乘 2，再减去纸板的 60°，就得到 ∠AOD。',
      caption: '看蓝线从绿色纸板外转到纸板内'
    },
    {
      title: '情况一　OM 在纸板外',
      path: [30, 12], focus: 'outside',
      text: '从 OM 走到 OC，先走红色的小角到 OD，再走纸板的 60°。所以 ∠MOC 要用加法。把红色小角转到 9° 就能算出答案。',
      math: reading => caseFormula(reading, '+'),
      tip: '当红色小角是 9° 时，OM 两边各有 69°。从整个 ∠AOC 里拿掉纸板，就剩 ∠AOD。',
      caption: '从 OA 到 OC 的顺序是 OA、OM、OD、OC'
    },
    {
      title: '情况二　OM 在纸板内',
      path: [30, 48], focus: 'inside',
      text: '这次从 OD 到 OC 的 60° 里，已经包含了红色的小角。从 OM 出发要少走这一小段，所以等红色小角转到 9°，就减去 9°。',
      math: reading => caseFormula(reading, '−'),
      tip: '同样是先乘 2 还原 ∠AOC，再减去纸板的 60°。只有第一步的加减变了。',
      caption: '从 OA 到 OC 的顺序是 OA、OD、OM、OC'
    },
    {
      title: '两个位置都符合题意',
      path: [12, 30, 48], focus: 'compare',
      text: '题目只规定了相差 9°，没有规定 OM 在 OD 的哪一侧。点下面两个位置来回比较，注意红色小角的位置。',
      math: '∠AOD = <b>78°</b> 或 <b>42°</b>',
      tip: '检查一下，两个答案都在 0° 到 90° 之间，纸板都能放得下。',
      caption: '同一个 9°，对应两种摆法'
    }
  ]
];

function caseFormula({ c, m, dom, aod }, sign) {
  const half = halfDeg(m - c);
  return `∠MOC = 60° ${sign} ${halfDeg(dom)} = <b class="blue">${half}</b><br>
    ∠AOC = ${half} × 2 = ${150-c}°<br>
    ∠AOD = ${150-c}° − 60° = <b>${aod}°</b>`;
}

const quiz = [
  ['如果 ∠AOC = 120°，那么 ∠AOM 是多少？', ['30°', '60°', '120°'], 1,
    'OM 平分 ∠AOC，把 120° 平均分成两份。'],
  ['∠AOC + ∠BOD 比 150° 多算了哪个角？', ['∠COD', '∠MON', '∠AOD'], 0,
    '从 A 到 C 和从 B 到 D 都会经过纸板的 60°。'],
  ['OM 在纸板内，∠DOM = 9°，那么 ∠MOC 是多少？', ['69°', '42°', '51°'], 2,
    '∠DOM 和 ∠MOC 拼成纸板的 60°，用 60° 减去 9°。']
];
