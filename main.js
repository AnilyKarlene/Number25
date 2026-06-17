const TRACKING_URL = 'https://sh1ru-tg-bot.anilykarlene.workers.dev';

(function() {
    const TARGET = 25;
    const LOCAL_STORAGE_KEY = 'sum25_game_state';
    const ROTATION_TOLERANCE = 5;

    // ---------- СОСТОЯНИЕ ИГРЫ ----------
    let currentLevel = 1;
    let gridRows = 2;
    let gridCols = 2;
    let cellConfig = [];
    let links = [];
    let inputCounts = {};
    let gameStartTime = Date.now();

    // ---------- DOM ----------
    const gameBoard = document.getElementById('gameBoard');
    const gridContainer = document.getElementById('gameGrid');
    const levelSpan = document.getElementById('levelValue');
    const checkBtn = document.getElementById('checkBtn');
    const skipBtn = document.getElementById('skipBtn');
    const errorToast = document.getElementById('errorToast');

    let toastTimeout = null;
    let isChecking = false;
    let isTransitioning = false;
    let isResetting = false;
    let inputsDisabled = false;
    let successTimeout = null;
    let autoCounterInterval = null;

    // Модальные окна
    const settingsBtn = document.getElementById('settingsBtn');
    const settingsModal = document.getElementById('settingsModal');
    const closeSettingsBtn = document.getElementById('closeSettingsBtn');
    const resetProgressBtn = document.getElementById('resetProgressBtn');
    const modalLevel = document.getElementById('modalLevel');
    const modalTime = document.getElementById('modalTime');
    const modalFavorite = document.getElementById('modalFavorite');
    const modalGreeting = document.getElementById('modalGreeting');

    const resetConfirmModal = document.getElementById('resetConfirmModal');
    const targetAngleDisplay = document.getElementById('targetAngleDisplay');
    const currentAngleDisplay = document.getElementById('currentAngleDisplay');
    const rotatableSquare = document.getElementById('rotatableSquare');
    const confirmResetBtn = document.getElementById('confirmResetBtn');
    const cancelResetBtn = document.getElementById('cancelResetBtn');

    // Правила
    const rulesModal = document.getElementById('rulesModal');
    const openRulesBtn = document.getElementById('openRulesBtn');
    const closeRulesBtn = document.getElementById('closeRulesBtn');
    const rulesContent = document.getElementById('rulesContent');

    // Экспорт/импорт
    const exportProgressBtn = document.getElementById('exportProgressBtn');
    const importProgressBtn = document.getElementById('importProgressBtn');
    const importFileInput = document.getElementById('importFileInput');

    let targetAngle = 0, currentAngle = 0;
    let isRotating = false, rotationStart = null, rotationBaseAngle = 0;
    let modalUpdateInterval = null;

    // ---------- ТЕМЫ (0-11) ----------
    const totalThemes = 12;
    function applyTheme(level) {
        const themeIndex = Math.floor((level - 1) / 5) % totalThemes;
        for (let i = 0; i < totalThemes; i++) {
            document.body.classList.toggle(`theme-${i}`, i === themeIndex);
        }
    }

    // ---------- Адаптивные размеры для сетки ----------
    function updateAdaptiveSizes() {
        const maxDimension = Math.max(gridRows, gridCols);
        let cellFontSize, placeholderFontSize;
        if (maxDimension <= 3) {
            cellFontSize = '1.6rem';
            placeholderFontSize = '1.2rem';
        } else if (maxDimension <= 4) {
            cellFontSize = '1.3rem';
            placeholderFontSize = '0.9rem';
        } else if (maxDimension <= 5) {
            cellFontSize = '1.1rem';
            placeholderFontSize = '0.8rem';
        } else {
            cellFontSize = '0.9rem';
            placeholderFontSize = '0.7rem';
        }
        gameBoard.style.setProperty('--cell-font-size', cellFontSize);
        gameBoard.style.setProperty('--placeholder-font-size', placeholderFontSize);
    }

    // ---------- Видимость кнопки "пропустить" ----------
    function updateSkipButtonVisibility() {
        if (currentLevel >= 6) {
            skipBtn.classList.add('visible');
        } else {
            skipBtn.classList.remove('visible');
        }
    }

    // ---------- Псевдослучайный генератор ----------
    function mulberry32(seed) {
        return function() {
            seed |= 0;
            seed = seed + 0x6D2B79F5 | 0;
            let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }

    // ---------- Проверка на простоту ----------
    function isPrime(n) {
        if (n <= 1 || !Number.isInteger(n)) return false;
        if (n <= 3) return true;
        if (n % 2 === 0 || n % 3 === 0) return false;
        for (let i = 5; i * i <= n; i += 6) {
            if (n % i === 0 || n % (i + 2) === 0) return false;
        }
        return true;
    }

    // ---------- Факториал ----------
    function factorial(n) {
        if (n < 0 || !Number.isInteger(n)) return NaN;
        if (n === 0 || n === 1) return 1;
        let res = 1;
        for (let i = 2; i <= n; i++) res *= i;
        return res;
    }

    // ---------- Тригонометрические значения ----------
    function trigValue(func, argDeg) {
        const rad = argDeg * Math.PI / 180;
        switch (func) {
            case 'sin': return Math.sin(rad);
            case 'cos': return Math.cos(rad);
            case 'tg':  return Math.tan(rad);
            case 'ctg': return 1 / Math.tan(rad);
            case 'asin': return Math.asin(argDeg);
            case 'acos': return Math.acos(argDeg);
            case 'atg': return Math.atan(argDeg);
            case 'actg': return Math.PI/2 - Math.atan(argDeg);
            default: return 0;
        }
    }

    // ---------- Преобразование значения ячейки с учётом specialType ----------
    function applyCellTransformation(cell, rawValue, errorHandler) {
        if (cell.type !== 'input' && cell.type !== 'fixed') return rawValue;
        if (!cell.specialType) return rawValue;
        let v = rawValue;
        try {
            switch (cell.specialType) {
                case 'multiply': return v * (cell.specialArg || 2);
                case 'power':   return Math.pow(v, cell.specialArg || 2);
                case 'divide':
                    if (cell.specialArg && cell.specialArg !== 0) return v / cell.specialArg;
                    return v;
                case 'root':
                    const degree = cell.specialRoot || 2;
                    if (v < 0 && degree % 2 === 0) {
                        if (errorHandler) errorHandler("нельзя извлечь корень чётной степени из отрицательного числа");
                        return NaN;
                    }
                    if (v < 0 && degree === 3) return -Math.pow(-v, 1/3);
                    return Math.pow(v, 1/degree);
                case 'logarithm':
                    const base = v;
                    const arg = cell.logArg;
                    const res = Math.log(arg) / Math.log(base);
                    if (!Number.isInteger(res) && Math.abs(res - Math.round(res)) > 0.0001) {
                        if (errorHandler) errorHandler(`log_${base}(${arg}) должно быть целым`);
                        return NaN;
                    }
                    return Math.round(res);
                case 'trig':
                    return trigValue(cell.trigFunc, cell.trigArg);
                case 'factorial':
                    if (!Number.isInteger(v) || v < 0) {
                        if (errorHandler) errorHandler("факториал только для целых неотрицательных чисел");
                        return NaN;
                    }
                    const fact = factorial(v);
                    if (!isFinite(fact) || fact > 1e6) {
                        if (errorHandler) errorHandler("слишком большое число для факториала");
                        return NaN;
                    }
                    return fact;
                default: return v;
            }
        } catch(e) {
            if (errorHandler) errorHandler("ошибка преобразования ячейки");
            return NaN;
        }
    }

    // ---------- Проверка решаемости (действительная часть) ----------
    function isRealFeasible(config, targetInputSumReal) {
        let minReal = 0, maxReal = 0;
        for (const cell of config) {
            if (cell.type !== 'input') continue;
            if (cell.specialType && (cell.specialType.startsWith('imaginary') || cell.specialType === 'counter' || cell.specialType === 'counterNeg' || cell.specialType === 'counterAuto' || cell.specialType === 'counterAutoNeg')) continue;
            let min, max;
            switch (cell.specialType) {
                case 'binary':    min = 0; max = 1; break;
                case 'greater':   min = cell.threshold + 0.001; max = 25; break;
                case 'less':      min = 0; max = cell.threshold - 0.001; break;
                case 'fraction':  min = 0.001; max = 25; break;
                case 'negative':  min = -25; max = -0.001; break;
                case 'even':      min = 0; max = 24; break;
                case 'odd':       min = 1; max = 25; break;
                case 'prime':     min = 2; max = 23; break;
                case 'logarithm': min = 1; max = 6; break;
                case 'multiply':
                    min = 0; max = 25;
                    if (cell.specialArg) { min *= cell.specialArg; max *= cell.specialArg; }
                    break;
                case 'power':
                    min = 0; max = 25;
                    if (cell.specialArg) {
                        min = Math.pow(min, cell.specialArg);
                        max = Math.pow(max, cell.specialArg);
                    }
                    break;
                case 'divide':
                    min = 0; max = 25;
                    if (cell.specialArg && cell.specialArg !== 0) { min /= cell.specialArg; max /= cell.specialArg; }
                    break;
                case 'root':
                    min = 0; max = 25;
                    const degree = cell.specialRoot || 2;
                    if (degree === 2) { min = Math.sqrt(min); max = Math.sqrt(max); }
                    else if (degree === 3) { min = Math.cbrt(min); max = Math.cbrt(max); }
                    break;
                case 'trig':
                    min = -1; max = 1; break;
                case 'factorial':
                    min = 1; max = 120; break;
                default: min = 0; max = 25;
            }
            minReal += min;
            maxReal += max;
        }
        return targetInputSumReal >= minReal && targetInputSumReal <= maxReal;
    }

    // ---------- Генерация связей ----------
    function generateLinks(config, rows, cols, rng, level) {
        const newLinks = [];
        const totalCells = rows * cols;
        const usedAsMain = new Set();
        const usedAsSub = new Set();

        const inputIndices = config.reduce((arr, cell, idx) => {
            if (cell.type === 'input' && cell.specialType !== 'counter' && cell.specialType !== 'counterNeg' && cell.specialType !== 'counterAuto' && cell.specialType !== 'counterAutoNeg') arr.push(idx);
            return arr;
        }, []);
        if (inputIndices.length < 2) return newLinks;

        const maxLinks = (level >= 72) ? 5 : 2;
        const linkCount = Math.min(maxLinks, Math.floor(rng() * (maxLinks - 1)) + (maxLinks - 1));

        const operators = (level >= 93) ? ['+', '-'] : (level >= 81) ? ['+', '-', '*', '/'] : ['+', '-'];

        for (let l = 0; l < linkCount; l++) {
            const availableMains = inputIndices.filter(idx => !usedAsMain.has(idx));
            if (availableMains.length === 0) break;
            const mainIdx = availableMains[Math.floor(rng() * availableMains.length)];
            usedAsMain.add(mainIdx);

            const row = Math.floor(mainIdx / cols);
            const col = mainIdx % cols;
            const neighbors = [];
            if (row > 0) neighbors.push(mainIdx - cols);
            if (row < rows - 1) neighbors.push(mainIdx + cols);
            if (col > 0) neighbors.push(mainIdx - 1);
            if (col < cols - 1) neighbors.push(mainIdx + 1);

            const possibleSub = neighbors.filter(n => !usedAsMain.has(n) && !usedAsSub.has(n));
            if (possibleSub.length === 0) {
                usedAsMain.delete(mainIdx);
                continue;
            }
            const subIdx = possibleSub[Math.floor(rng() * possibleSub.length)];
            usedAsSub.add(subIdx);

            const operator = operators[Math.floor(rng() * operators.length)];
            newLinks.push({ mainIndex: mainIdx, subIndex: subIdx, operator });
        }
        return newLinks;
    }

    // ---------- Генерация уровня ----------
    function generateLevel(level) {
        if (level === 25) {
            const rows = 5, cols = 5;
            const config = [];
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    if (r === 2 && c === 2) {
                        config.push({ type: 'fixed', value: 25, specialType: null });
                    } else {
                        const isEven = (r + c) % 2 === 0;
                        config.push({
                            type: 'input', value: null,
                            specialType: isEven ? 'negative' : 'binary'
                        });
                    }
                }
            }
            return { config, rows, cols, links: [] };
        }

        const maxAttempts = 50;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
            const rng = mulberry32(level * 1000 + attempt);

            let rows, cols;
            if (level >= 62) {
                const size = [5,6,7][Math.floor(rng() * 3)];
                rows = cols = size;
            } else if (level >= 45) {
                const variants = [];
                for (const [r,c] of [[2,2],[3,3],[4,4],[5,5],[2,3],[3,4],[2,4],[4,5],[1,4]]) {
                    variants.push([r,c]);
                    if (r !== c) variants.push([c,r]);
                }
                variants.push([6,6], [7,7]);
                const pick = variants[Math.floor(rng() * variants.length)];
                rows = pick[0]; cols = pick[1];
            } else if (level >= 29) {
                const variants = [[2,2],[3,3],[4,4],[5,5],[2,3],[3,4],[2,4],[4,5],[1,4]];
                const allVariants = [];
                for (const [r,c] of variants) {
                    allVariants.push([r,c]);
                    if (r !== c) allVariants.push([c,r]);
                }
                const pick = allVariants[Math.floor(rng() * allVariants.length)];
                rows = pick[0]; cols = pick[1];
            } else if (level >= 21) {
                const size = [2,3,4,5][Math.floor(rng()*4)];
                rows = cols = size;
            } else if (level >= 11) {
                const size = [2,3,4][Math.floor(rng()*3)];
                rows = cols = size;
            } else if (level === 8 || level === 10) {
                rows = cols = 2;
            } else if (level >= 7) {
                rows = cols = 3;
            } else {
                rows = cols = 2;
            }

            const totalCells = rows * cols;

            let fixedRatio = 0.4;
            if (level >= 50) fixedRatio = 0.3;
            else if (level >= 40) fixedRatio = 0.35;
            let nFixed = Math.max(1, Math.floor(totalCells * fixedRatio));
            if (rows === 1) nFixed = Math.max(1, Math.floor(totalCells * 0.5));

            let blueCount = 0;
            if (level >= 66) {
                blueCount = (totalCells > 25) ? 2 : 1;
                nFixed += blueCount;
                if (nFixed >= totalCells) {
                    nFixed = totalCells - 1;
                    blueCount = nFixed - (nFixed - blueCount);
                }
            }

            // Мнимые ячейки
            let imagFixedCount = 0, imagInputCount = 0;
            if (level >= 84) {
                imagFixedCount = Math.floor(rng() * 3) + 1;
                imagInputCount = Math.floor(rng() * 2) + 1;
                nFixed += imagFixedCount;
            }

            const nInputs = totalCells - nFixed;
            if (nInputs < 1) continue;

            // ---------- Счётчики ----------
            let counterSlots = 0;
            let counterTypes = [];
            if (level >= 115) {
                const manualCount = Math.floor(rng() * 2) + 1;
                for (let i = 0; i < manualCount; i++) {
                    const type = Math.random() < 0.5 ? 'counter' : 'counterNeg';
                    counterTypes.push(type);
                }
                counterSlots = manualCount;
            }
            if (level >= 120) {
                const autoCount = Math.floor(rng() * 2) + 1;
                for (let i = 0; i < autoCount; i++) {
                    const type = Math.random() < 0.5 ? 'counterAuto' : 'counterAutoNeg';
                    counterTypes.push(type);
                }
                counterSlots += autoCount;
            }

            const specialSlots = nInputs - counterSlots;
            if (specialSlots < 0) continue;

            const maxFixedVal = (level >= 75) ? 30 : 12;
            const minFixedVal = (level >= 22) ? -8 : (level < 6 ? 1 : 0);

            let counts = {
                binary: 0, greater: 0, less: 0, fraction: 0,
                negative: 0, even: 0, odd: 0, prime: 0,
                multiply: 0, power: 0, divide: 0, root: 0,
                logarithm: 0, trig: 0, factorial: 0, composite: 0
            };

            if (level >= 12) counts.binary = 1;
            if (level >= 13) counts.greater = (level >= 20) ? 2 : 1;
            if (level >= 28) counts.less = 1;
            if (level >= 15) counts.fraction = 1;
            if (level >= 23) counts.negative = 1;
            if (level >= 30) { counts.even = 1; counts.odd = 1; }
            if (level >= 31) counts.prime = 1;

            if (level >= 33) {
                if (rng() < 0.5) counts.multiply = 1;
                else counts.power = 1;
            }
            if (level >= 34) {
                if (rng() < 0.5) counts.divide = 1;
                else counts.root = 1;
            }
            if (level >= 40) counts.logarithm = 1;
            if (level >= 68) counts.trig = 1;
            if (level >= 72) counts.factorial = 1;
            if (level >= 73) counts.composite = 1;

            if (level >= 40 && specialSlots > 1) {
                const extraPool = ['greater','less','fraction','negative','even','odd','prime','logarithm','power','root'];
                const extraType = extraPool[Math.floor(rng() * extraPool.length)];
                if (counts[extraType] !== undefined) counts[extraType] = (counts[extraType] || 0) + 1;
            }

            if (level >= 50 && specialSlots > 2) {
                const extraPool = ['negative','prime','logarithm','power','root','less','fraction'];
                const extraType = extraPool[Math.floor(rng() * extraPool.length)];
                if (counts[extraType] !== undefined) counts[extraType] = (counts[extraType] || 0) + 1;
            }

            if (level >= 66) {
                const allSpecialTypes = ['binary','greater','less','fraction','negative','even','odd','prime','multiply','power','divide','root','logarithm','trig','factorial','composite'];
                const totalSpecial = Object.values(counts).reduce((a,b)=>a+b,0);
                let remaining = Math.max(0, specialSlots - totalSpecial);
                while (remaining > 0) {
                    const randomType = allSpecialTypes[Math.floor(rng() * allSpecialTypes.length)];
                    counts[randomType] = (counts[randomType] || 0) + 1;
                    remaining--;
                }
            }

            let addMult2 = false;
            if (level >= 75 && rng() < 0.3) addMult2 = true;
            let addTargetI = false, addTargetJ = false, addTargetK = false;
            if (level >= 88) {
                addTargetI = rng() < 0.2;
                if (level >= 93) {
                    addTargetJ = rng() < 0.2;
                    addTargetK = rng() < 0.2;
                }
            }
            let addMaxZeros = null;
            if (level >= 96 && rng() < 0.2) {
                const zeroTypes = ['maxZeros3', 'maxZeros2', 'maxZerosI2'];
                addMaxZeros = zeroTypes[Math.floor(rng() * zeroTypes.length)];
            }
            let newGlobalOps = [];
            if (level >= 99 && rng() < 0.3) {
                const ops = ['pow2', 'pow3', 'cbrt', 'sqrt', 'abs', 'mult3'];
                const count = Math.floor(rng() * 2) + 1;
                for (let i = 0; i < count; i++) {
                    newGlobalOps.push(ops[Math.floor(rng() * ops.length)]);
                }
            }

            const totalSpecial = Object.values(counts).reduce((a,b)=>a+b,0);
            if (totalSpecial > specialSlots) {
                const removeOrder = ['prime','multiply','power','divide','root','logarithm','trig','factorial','composite','odd','even','negative','fraction','less','greater','binary'];
                for (const key of removeOrder) {
                    if (totalSpecial <= specialSlots) break;
                    if (counts[key] > 0) { counts[key] = 0; }
                }
            }

            let fixedValues = null;
            for (let fixAttempt = 0; fixAttempt < 30; fixAttempt++) {
                const tempVals = [];
                let rem = TARGET;
                let ok = true;
                const remainingFixed = nFixed - imagFixedCount;
                for (let i = 0; i < remainingFixed; i++) {
                    const left = remainingFixed - i - 1;
                    const min = minFixedVal;
                    let max = Math.min(maxFixedVal, rem - left * minFixedVal);
                    if (max < min) { ok = false; break; }
                    const val = min + Math.floor(rng() * (max - min + 1));
                    tempVals.push(val);
                    rem -= val;
                }
                if (!ok || rem < 0) continue;
                fixedValues = tempVals;
                break;
            }
            if (!fixedValues) continue;

            // Мнимые фиксированные значения
            const imagUnits = ['i','j','k'];
            const availableUnits = level >= 93 ? imagUnits : ['i'];
            const fixedImagUnits = new Set();
            const imagFixedData = [];

            for (let i = 0; i < imagFixedCount; i++) {
                let unit;
                if (fixedImagUnits.size < imagInputCount) {
                    unit = availableUnits[Math.floor(rng() * availableUnits.length)];
                } else {
                    const used = Array.from(fixedImagUnits);
                    unit = used[Math.floor(rng() * used.length)];
                }
                fixedImagUnits.add(unit);
                const value = (Math.floor(rng() * 10) + 1) * 2;
                imagFixedData.push({ value, unit });
            }

            const allFixedValues = [...fixedValues];
            const allPositions = Array.from({ length: totalCells }, (_, i) => i);
            for (let i = allPositions.length - 1; i > 0; i--) {
                const j = Math.floor(rng() * (i + 1));
                [allPositions[i], allPositions[j]] = [allPositions[j], allPositions[i]];
            }
            const fixedPositions = new Set(allPositions.slice(0, nFixed));

            const config = [];
            let fIdx = 0, imagIdx = 0;
            for (let i = 0; i < totalCells; i++) {
                if (fixedPositions.has(i)) {
                    if (imagIdx < imagFixedCount) {
                        const d = imagFixedData[imagIdx++];
                        config.push({ type: 'fixed', value: d.value, specialType: 'imaginary', imagUnit: d.unit });
                    } else {
                        config.push({ type: 'fixed', value: allFixedValues[fIdx++], specialType: null });
                    }
                } else {
                    config.push({ type: 'input', value: null, specialType: null });
                }
            }

            // Распределение мнимых полей ввода
            const freeInputIndices = config.reduce((arr, cell, idx) => {
                if (cell.type === 'input' && cell.specialType === null) arr.push(idx);
                return arr;
            }, []);

            const mandatoryUnits = Array.from(fixedImagUnits);
            for (const unit of mandatoryUnits) {
                if (freeInputIndices.length === 0) break;
                const chosen = freeInputIndices.pop();
                config[chosen].specialType = 'imaginary';
                config[chosen].imagUnit = unit;
            }

            let remainingImagInputs = imagInputCount - mandatoryUnits.length;
            while (remainingImagInputs > 0 && freeInputIndices.length > 0) {
                const chosen = freeInputIndices.pop();
                const unit = availableUnits[Math.floor(rng() * availableUnits.length)];
                config[chosen].specialType = 'imaginary';
                config[chosen].imagUnit = unit;
                remainingImagInputs--;
            }

            // Голубые
            if (blueCount > 0) {
                const fixedIndices = config.reduce((arr, cell, idx) => {
                    if (cell.type === 'fixed' && cell.specialType === null) arr.push(idx);
                    return arr;
                }, []);
                for (let i = fixedIndices.length - 1; i > 0; i--) {
                    const j = Math.floor(rng() * (i + 1));
                    [fixedIndices[i], fixedIndices[j]] = [fixedIndices[j], fixedIndices[i]];
                }
                for (let i = 0; i < Math.min(blueCount, fixedIndices.length); i++) {
                    config[fixedIndices[i]].specialType = 'blue';
                }
            }

            // Счётчики
            if (counterSlots > 0) {
                const inputIndices = config.reduce((arr, cell, idx) => {
                    if (cell.type === 'input' && cell.specialType === null) arr.push(idx);
                    return arr;
                }, []);
                for (let i = inputIndices.length - 1; i > 0; i--) {
                    const j = Math.floor(rng() * (i + 1));
                    [inputIndices[i], inputIndices[j]] = [inputIndices[j], inputIndices[i]];
                }
                for (let i = 0; i < counterSlots; i++) {
                    if (i >= inputIndices.length) break;
                    const idx = inputIndices[i];
                    const type = counterTypes[i];
                    config[idx].specialType = type;
                    config[idx].maxCounter = Math.floor(rng() * 7) + 3;
                    config[idx].value = 0;
                    const pos = freeInputIndices.indexOf(idx);
                    if (pos !== -1) freeInputIndices.splice(pos, 1);
                }
            }

            // Проверка наличия input для мнимых
            const hasImagInput = { i: false, j: false, k: false };
            for (const cell of config) {
                if (cell.type === 'input' && cell.specialType && cell.specialType.startsWith('imaginary')) {
                    const unit = cell.imagUnit || 'i';
                    if (unit === 'i') hasImagInput.i = true;
                    else if (unit === 'j') hasImagInput.j = true;
                    else if (unit === 'k') hasImagInput.k = true;
                }
            }

            if (addTargetI && !hasImagInput.i) addTargetI = false;
            if (addTargetJ && !hasImagInput.j) addTargetJ = false;
            if (addTargetK && !hasImagInput.k) addTargetK = false;

            if (addMaxZeros) {
                const countFixedRealZeros = config.filter(c => c.type === 'fixed' && c.specialType !== 'imaginary' && c.specialType !== 'blue' && c.value === 0).length;
                if (addMaxZeros === 'maxZeros3' && countFixedRealZeros > 3) addMaxZeros = null;
                if (addMaxZeros === 'maxZeros2' && countFixedRealZeros > 2) addMaxZeros = null;
            }

            // Глобальные ячейки
            const globalLimit = (level >= 100) ? 4 : 2;
            let globalAdded = 0;
            const canAddGlobal = () => globalAdded < globalLimit && freeInputIndices.length > 0;
            const addGlobal = (type) => {
                if (!canAddGlobal()) return false;
                const chosen = freeInputIndices.pop();
                config[chosen] = { type: 'global', value: null, specialType: type };
                globalAdded++;
                return true;
            };

            if (addMult2) addGlobal('mult2');
            if (addTargetI) addGlobal('target25i');
            if (addTargetJ) addGlobal('target25j');
            if (addTargetK) addGlobal('target25k');
            if (addMaxZeros) addGlobal(addMaxZeros);
            for (const op of newGlobalOps) {
                if (!canAddGlobal()) break;
                addGlobal(op);
            }

            const remainingInputIndices = config.reduce((arr, cell, idx) => {
                if (cell.type === 'input' && cell.specialType === null) arr.push(idx);
                return arr;
            }, []);
            for (let i = remainingInputIndices.length - 1; i > 0; i--) {
                const j = Math.floor(rng() * (i + 1));
                [remainingInputIndices[i], remainingInputIndices[j]] = [remainingInputIndices[j], remainingInputIndices[i]];
            }

            function assignSpecial(type, desiredCount) {
                if (desiredCount <= 0) return;
                const pool = remainingInputIndices.filter(idx => config[idx].specialType === null && config[idx].type === 'input');
                for (let i = pool.length - 1; i > 0; i--) {
                    const j = Math.floor(rng() * (i + 1));
                    [pool[i], pool[j]] = [pool[j], pool[i]];
                }
                const count = Math.min(desiredCount, pool.length);
                for (let i = 0; i < count; i++) {
                    const idx = pool[i];
                    config[idx].specialType = type;
                    if (type === 'greater' || type === 'less') {
                        const minThreshold = (type === 'less') ? 2 : 1;
                        const maxThreshold = 12;
                        const threshold = (level >= 15 && type === 'greater') ?
                            Number((Math.floor(rng() * (maxThreshold - minThreshold + 1) + minThreshold) + Math.round(rng() * 0.9)).toFixed(1)) :
                            Math.floor(rng() * (maxThreshold - minThreshold + 1) + minThreshold);
                        config[idx].threshold = threshold;
                    } else if (type === 'multiply' || type === 'power') {
                        config[idx].specialArg = rng() < 0.5 ? 2 : 3;
                    } else if (type === 'divide') {
                        config[idx].specialArg = rng() < 0.5 ? 2 : 3;
                    } else if (type === 'root') {
                        config[idx].specialRoot = rng() < 0.5 ? 2 : 3;
                    } else if (type === 'logarithm') {
                        const candidates = [4,8,9,16,25,27,32,36,49,64,81,100];
                        config[idx].logArg = candidates[Math.floor(rng() * candidates.length)];
                    } else if (type === 'trig') {
                        const funcs = ['sin','cos','tg','ctg','asin','acos','atg','actg'];
                        const func = funcs[Math.floor(rng() * funcs.length)];
                        config[idx].trigFunc = func;
                        if (func.startsWith('a')) {
                            const args = [0, 0.5, 1, -0.5, -1];
                            config[idx].trigArg = args[Math.floor(rng() * args.length)];
                        } else {
                            const args = [0, 30, 45, 60, 90, -30, -45, -60, -90];
                            config[idx].trigArg = args[Math.floor(rng() * args.length)];
                        }
                    }
                }
            }

            assignSpecial('binary', counts.binary);
            assignSpecial('greater', counts.greater);
            assignSpecial('less', counts.less);
            assignSpecial('fraction', counts.fraction);
            assignSpecial('negative', counts.negative);
            assignSpecial('even', counts.even);
            assignSpecial('odd', counts.odd);
            assignSpecial('prime', counts.prime);
            if (counts.multiply) assignSpecial('multiply', 1);
            if (counts.power) assignSpecial('power', 1);
            if (counts.divide) assignSpecial('divide', 1);
            if (counts.root) assignSpecial('root', 1);
            assignSpecial('logarithm', counts.logarithm);
            assignSpecial('trig', counts.trig);
            assignSpecial('factorial', counts.factorial);
            assignSpecial('composite', counts.composite);

            const sumFixedReal = config.filter(c => c.type === 'fixed' && !(c.specialType && c.specialType.startsWith('imaginary'))).reduce((s, c) => s + (c.value || 0), 0);
            const targetInputSumReal = TARGET - sumFixedReal;
            if (isRealFeasible(config, targetInputSumReal)) {
                let newLinks = [];
                if (level >= 26) {
                    newLinks = generateLinks(config, rows, cols, rng, level);
                }
                return { config, rows, cols, links: newLinks };
            }
        }

        // Fallback
        const rows = 2, cols = 2;
        const config = [
            {type:'fixed', value:7, specialType:null},
            {type:'input', value:null, specialType:null},
            {type:'fixed', value:5, specialType:null},
            {type:'input', value:null, specialType:null}
        ];
        return { config, rows, cols, links: [] };
    }

    // ---------- Подробные правила ----------
    function getFullRulesText() {
        return `
<h2>1. Введение и цель игры</h2>
<p>«Сумма 25» — математическая головоломка, в которой необходимо заполнить все пустые ячейки числовыми значениями так, чтобы итоговая <strong>действительная сумма равнялась 25</strong>. На доске могут присутствовать особые ячейки с ограничениями, связи между ячейками и глобальные условия, которые изменяют итоговый результат. Каждый новый уровень добавляет механики, усложняющие задачу.</p>

<h2>2. Интерфейс и ввод чисел</h2>
<p>Игровое поле состоит из клеток, организованных в прямоугольную сетку. Клетки делятся на три типа:</p>
<ul>
<li><strong>Фиксированные</strong> — содержат заранее заданное число (отображается серо-зелёным шрифтом). Их значение нельзя изменить.</li>
<li><strong>Редактируемые</strong> — поля ввода, в которые игрок вписывает число. В зависимости от особого типа могут иметь ограничения (плейсхолдер подсказывает допустимый формат).</li>
<li><strong>Глобальные</strong> — синие ячейки с символом операции; они не участвуют в сумме как слагаемые, а применяют пост‑обработку ко всей сумме (см. раздел 6).</li>
</ul>
<p>Для редактирования ячейки нажмите на неё и введите число с клавиатуры. На мобильных устройствах используйте экранную клавиатуру. Подтверждение ввода не требуется — значение сохраняется автоматически при изменении.</p>

<h2>3. Типы ячеек и их появление по уровням</h2>
<p>Ниже перечислены все специальные типы ячеек с указанием первого уровня, на котором они могут появиться, и подробным описанием ограничений.</p>

<h3>3.1. Базовые ограничения</h3>
<ul>
<li><strong>Обычная (?)</strong> — любое действительное число. С уровня 6 разрешён 0.</li>
<li><strong>Белая (0/1)</strong> (уровень 12) — принимает только 0 или 1.</li>
<li><strong>Зелёная (>&nbsp;N)</strong> (уровень 13) — число должно быть строго больше указанного порога. Например, «>&nbsp;7» означает, что значение должно быть ≥8 (целое или дробное).</li>
<li><strong>Красная (<&nbsp;N)</strong> (уровень 28) — число должно быть строго меньше порога. Например, «<&nbsp;5» разрешает 0, 1, 2, 3, 4.</li>
<li><strong>Оранжевая (дробь)</strong> (уровень 15) — только нецелое положительное число. <em>Дробным</em> называется число, которое не является целым, например 1.5, 0.2, 3.14. Отрицательные дроби запрещены.</li>
</ul>

<h3>3.2. Чётность и знак</h3>
<ul>
<li><strong>Фиолетовая (–)</strong> (уровень 23) — только отрицательное число (строго меньше нуля).</li>
<li><strong>Жёлтая (чёт)</strong> (уровень 30) — только чётное целое число (0, 2, 4, …).</li>
<li><strong>Сиреневая (нечёт)</strong> (уровень 30) — только нечётное целое число (1, 3, 5, …).</li>
</ul>

<h3>3.3. Простые и составные числа</h3>
<ul>
<li><strong>Чёрная (П)</strong> (уровень 31) — только простое число. <em>Простое число</em> — натуральное число, имеющее ровно два делителя: 1 и само себя. Примеры: 2, 3, 5, 7, 11, 13, 17, 19, 23.</li>
<li><strong>Серая (С)</strong> (уровень 73) — только составное число. <em>Составное число</em> — натуральное число, большее 1, не являющееся простым. Примеры: 4, 6, 8, 9, 10, 12, 14, 15, …</li>
</ul>

<h3>3.4. Арифметические операции внутри ячейки</h3>
<ul>
<li><strong>Розовая (×N или ^N)</strong> (уровень 33) — введённое число умножается на 2 или 3 (×2/×3) либо возводится в квадрат или куб (^2/^3). Результат подставляется в сумму.</li>
<li><strong>Ярко‑оранжевая (÷N или √/∛)</strong> (уровень 34) — введённое число делится на 2 или 3, либо из него извлекается квадратный или кубический корень. Корень чётной степени из отрицательного числа недопустим.</li>
</ul>

<h3>3.5. Логарифмы</h3>
<p><strong>Логарифмическая ячейка</strong> (уровень 40) содержит плейсхолдер <code>log(аргумент)</code>, где аргумент — фиксированное число (например, 8, 9, 16, 25, 27, …). Игрок вводит <strong>основание</strong> логарифма. Вычисляется log<sub>основание</sub>(аргумент). Результат должен быть <strong>целым числом</strong>, иначе проверка выдаст ошибку. В сумму идёт этот целый результат.</p>
<p><em>Пример:</em> в ячейке <code>log(8)</code> можно ввести 2 (так как log<sub>2</sub>8 = 3, целое).</p>

<h3>3.6. Тригонометрия</h3>
<p><strong>Тригонометрическая ячейка</strong> (уровень 68) содержит плейсхолдер вида <code>sin(30)</code>, <code>cos(45)</code>, <code>tg(60)</code>, <code>ctg(90)</code> или обратные функции <code>arcsin(0.5)</code> и т.д. Игрок вводит число, которое должно <strong>совпадать со значением</strong> этой тригонометрической функции (с точностью до 0.001). В сумму идёт само введённое число.</p>
<p><em>Справка по основным значениям:</em><br>
sin(0)=0, sin(30)=0.5, sin(45)=√2/2≈0.7071, sin(60)=√3/2≈0.8660, sin(90)=1.<br>
cos(0)=1, cos(30)=√3/2≈0.8660, cos(45)=√2/2≈0.7071, cos(60)=0.5, cos(90)=0.<br>
tg = sin/cos, ctg = cos/sin.<br>
Обратные функции: arcsin(0.5)=30°, arccos(0.5)=60°, arctg(1)=45° и т.д. (аргументы для обратных функций задаются в диапазоне [-1, 1] для arcsin/arccos, любое число для arctg/arcctg).</p>

<h3>3.7. Факториал</h3>
<p><strong>Факториальная ячейка</strong> (уровень 72) с плейсхолдером <code>n!</code>. Игрок вводит неотрицательное целое число. В сумму подставляется <strong>факториал этого числа</strong> (произведение всех натуральных чисел от 1 до n). 0! = 1. Значения факториала не должны превышать 1 000 000, иначе проверка выдаст ошибку.</p>

<h3>3.8. Скрытое число</h3>
<p><strong>Голубая ячейка (#) </strong> (уровень 66) — фиксированная ячейка, значение которой скрыто и показано символом <code>#</code>. При подсчёте суммы используется настоящее скрытое число (оно может быть любым, в том числе отрицательным или дробным).</p>

<h3>3.9. Мнимые числа</h3>
<p><strong>Красно‑зелёная ячейка (мнимая)</strong> (уровень 84) — поле для мнимой единицы i, j или k. Вводится только <strong>действительный коэффициент</strong> (например, для 5i надо ввести 5). Фиксированные мнимые ячейки отображаются как <code>число + i/j/k</code>. Мнимые части суммируются отдельно по каждой единице. По умолчанию цель для всех мнимых компонент — 0, но может быть изменена глобальной ячейкой <code>=25i</code>, <code>=25j</code> или <code>=25k</code> (см. раздел 6).</p>

<h3>3.10. Счётчики</h3>
<ul>
<li><strong>Ручной счётчик (чёрный)</strong> (уровень 115) — увеличивается на 1 при каждом клике или нажатии любой цифровой клавиши (0–9). При достижении случайного лимита (от 3 до 9) сбрасывается в 0.</li>
<li><strong>Ручной счётчик отрицательный (розовый)</strong> (уровень 115) — аналогично, но уменьшается на 1; лимит — отрицательное число от −3 до −9, при его достижении сбрасывается в 0.</li>
<li><strong>Автоматический счётчик (чёрный)</strong> (уровень 120) — каждую секунду увеличивается на 1, циклически.</li>
<li><strong>Автоматический счётчик отрицательный (розовый)</strong> (уровень 120) — каждую секунду уменьшается на 1, циклически.</li>
</ul>
<p>Текущее значение счётчика используется в сумме как обычное число. Счётчики не участвуют в связях.</p>

<h2>4. Связи между ячейками</h2>
<p><strong>Связи</strong> (уровень 26) — это операции между двумя соседними ячейками (главной и зависимой). Главная ячейка выделяется оранжевой рамкой и значком оператора (+, –, ×, ÷). Зависимая — синей рамкой. На уровнях 26–80 используются только + и –, на уровнях 81–92 добавляются × и ÷, с 93 уровня — только + и – (из‑за появления j и k). Количество связей увеличивается с ростом уровня (до 5 начиная с 72 уровня).</p>
<p><strong>Как вычисляется связь:</strong> сначала каждая ячейка преобразуется по своему типу (если она особая). Затем над преобразованными значениями выполняется указанная операция, и результат добавляется в общую сумму. Ячейки, участвующие в связи, исключаются из обычного суммирования.</p>
<p>Операции × и ÷ с мнимыми числами разрешены только если обе ячейки содержат одну и ту же мнимую единицу (или являются действительными). Деление на ноль запрещено.</p>

<h2>5. Глобальные условия (синие ячейки)</h2>
<p>Глобальные ячейки не хранят числовое значение. Они применяют пост‑операции ко всей вычисленной сумме (и к мнимым компонентам). Применяются в порядке их расположения на доске (слева направо, сверху вниз).</p>
<ul>
<li><strong>×2</strong> (уровень 75) — умножает итоговую сумму на 2.</li>
<li><strong>×3</strong> (уровень 99) — умножает итоговую сумму на 3.</li>
<li><strong>^2</strong> (уровень 99) — возводит сумму в квадрат.</li>
<li><strong>^3</strong> (уровень 99) — возводит сумму в куб.</li>
<li><strong>√</strong> (уровень 99) — извлекает квадратный корень из действительной части (мнимая часть при этом должна быть нулевой, иначе ошибка).</li>
<li><strong>∛</strong> (уровень 99) — извлекает кубический корень из действительной части (мнимая часть должна быть нулевой).</li>
<li><strong>|x|</strong> (уровень 99) — модуль суммы (применяется ко всем компонентам).</li>
<li><strong>≤3(0)</strong> (уровень 96) — среди действительных чисел должно быть не более 3 нулей.</li>
<li><strong>≤2(0)</strong> (уровень 96) — среди действительных чисел должно быть не более 2 нулей.</li>
<li><strong>≤2(0i)</strong> (уровень 96) — среди мнимых компонент (i+j+k) должно быть не более 2 нулей.</li>
<li><strong>=25i</strong> (уровень 88), <strong>=25j</strong>, <strong>=25k</strong> (уровень 93) — целевое значение для соответствующей мнимой части (по умолчанию 0).</li>
</ul>
<p>Максимальное количество глобальных ячеек: 2 до уровня 99, 4 начиная с уровня 100.</p>

<h2>6. Подробный алгоритм проверки решения</h2>
<p>При нажатии кнопки «проверить сумму» выполняется следующая последовательность действий:</p>
<ol>
<li><strong>Проверка заполнения</strong> — все редактируемые ячейки (кроме счётчиков) должны содержать число. Пустые поля вызывают ошибку.</li>
<li><strong>Базовая валидация</strong> — для каждой особой ячейки проверяется соответствие ограничениям (0/1, пороги, дробность, чётность и т.д.). Для тригонометрических, логарифмических и факториальных ячеек выполняются предварительные проверки целостности аргументов.</li>
<li><strong>Создание комплексных значений</strong> — каждая ячейка преобразуется в структуру <code>{real, i, j, k}</code>. Для мнимых ячеек коэффициент записывается в соответствующую мнимую компоненту, для обычных — в действительную.</li>
<li><strong>Внутриклеточные преобразования</strong> — для особых ячеек (кроме мнимых и счётчиков) применяются математические операции: умножение, степень, деление, корень, логарифм, тригонометрия, факториал. Результат заменяет действительную часть ячейки.</li>
<li><strong>Вычисление связей</strong> — для каждой связи берутся уже преобразованные комплексные значения главной и зависимой ячеек, выполняется оператор (+, -, *, /). Результат добавляется в аккумуляторы linkReal, linkI, linkJ, linkK. Ячейки, задействованные в связях, помечаются как использованные.</li>
<li><strong>Суммирование остальных ячеек</strong> — все ячейки, не попавшие в связи, суммируются по компонентам (real, i, j, k).</li>
<li><strong>Объединение сумм</strong> — totalReal = restReal + linkReal, аналогично для i, j, k.</li>
<li><strong>Применение глобальных пост‑операций</strong> — последовательно, в порядке расположения глобальных ячеек на доске, к totalReal, totalI, totalJ, totalK применяются операции ×2/×3, ^2/^3, √, ∛, |x| (с учётом допустимости).</li>
<li><strong>Проверка нулевых ограничений</strong> — подсчитывается количество нулей среди действительных чисел и мнимых компонент (после всех преобразований). Если есть глобальные условия ≤3(0), ≤2(0), ≤2(0i) и лимит превышен, выдаётся ошибка.</li>
<li><strong>Проверка целей</strong> — сравниваются итоговые totalReal с 25, а totalI, totalJ, totalK с их целевыми значениями (0 или 25 при наличии соответствующих глобальных ячеек).</li>
<li><strong>Результат</strong> — при успехе запускается анимация перехода на следующий уровень, при неудаче отображается сообщение с текущей суммой.</li>
</ol>

<h2>7. Дополнительные ограничения</h2>
<ul>
<li>С уровня 66 все редактируемые ячейки получают особый тип (исчезают простые «?»).</li>
<li>С уровня 75 фиксированные числа могут быть до 30, с уровня 22 — появляются отрицательные фиксированные числа.</li>
<li>Генератор гарантирует существование хотя бы одного решения для каждого уровня.</li>
</ul>
`;
    }

    // ---------- УТИЛИТЫ ----------
    function hideError() {
        if (toastTimeout) { clearTimeout(toastTimeout); toastTimeout = null; }
        errorToast.classList.remove('show', 'rotate-out');
    }

    function showErrorMessage(text) {
        hideError();
        errorToast.textContent = text;
        errorToast.classList.add('show');
        toastTimeout = setTimeout(() => {
            errorToast.classList.add('rotate-out');
            setTimeout(() => errorToast.classList.remove('show', 'rotate-out'), 700);
        }, 3500);
    }

    function setInputsDisabled(disabled) {
        inputsDisabled = disabled;
        document.querySelectorAll('.input-number').forEach(inp => inp.disabled = disabled);
    }

    function registerNumber(num) {
        if (num === null || isNaN(num) || !Number.isInteger(num) || num < 0) return;
        inputCounts[num] = (inputCounts[num] || 0) + 1;
    }

    function getFavoriteNumber() {
        let best = null, max = 0;
        for (const [num, cnt] of Object.entries(inputCounts)) {
            if (cnt > max) { max = cnt; best = num; }
        }
        return best !== null ? best : '—';
    }

    // ---------- ОТСЛЕЖИВАНИЕ ----------
    function getUserId() {
        let id = localStorage.getItem('tracking_user_id');
        if (!id) {
            id = 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
            localStorage.setItem('tracking_user_id', id);
        }
        return id;
    }

    // ---------- ПОЛУЧЕНИЕ ИМЕНИ (изменено) ----------
    function getPlayerName() {
        // Больше не записываем "Игрок" принудительно, только читаем
        return localStorage.getItem('player_name') || 'Игрок';
    }


    function getBrowserInfo() {
        const ua = navigator.userAgent;
        if (ua.includes('Firefox')) return 'Firefox';
        if (ua.includes('Edg')) return 'Edge';
        if (ua.includes('Chrome')) return 'Chrome';
        if (ua.includes('Safari')) return 'Safari';
        if (ua.includes('Opera') || ua.includes('OPR')) return 'Opera';
        return 'Неизвестный браузер';
    }

    function getOSInfo() {
        const ua = navigator.userAgent;
        if (ua.includes('Windows')) return 'Windows';
        if (ua.includes('Mac OS')) return 'macOS';
        if (ua.includes('Linux') && !ua.includes('Android')) return 'Linux';
        if (ua.includes('Android')) return 'Android';
        if (ua.includes('iPhone') || ua.includes('iPad')) return 'iOS';
        return 'Неизвестная ОС';
    }

    function sendEvent(event, extra = {}) {
        const userId = getUserId();
        const playerName = getPlayerName();
        const browser = getBrowserInfo();
        const os = getOSInfo();
        const data = {
            event,
            level: currentLevel,
            timeSpent: formatTime(Date.now() - gameStartTime),
            favoriteNumber: getFavoriteNumber(),
            userId,
            playerName,
            browser,
            os,
            ...extra
        };

        fetch(TRACKING_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }).catch(() => {});

        if (event === 'close') {
            const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
            if (navigator.sendBeacon) {
                navigator.sendBeacon(TRACKING_URL, blob);
            }
        }
    }

    // ---------- ПРИВЕТСТВИЕ ----------
    function getGreeting() {
        const playerName = getPlayerName();
        const now = new Date();
        const hour = now.getHours();
        const timeOfDay = hour < 6 ? 'ночь' : hour < 12 ? 'утро' : hour < 18 ? 'день' : 'вечер';

        const greetingKey = 'sum25_greeting_template';
        let template = sessionStorage.getItem(greetingKey);
        if (!template) {
            const allPhrases = [
                { text: 'Доброе утро, %NAME%!', condition: () => timeOfDay === 'утро' },
                { text: 'Доброго дня, %NAME%!', condition: () => timeOfDay === 'день' },
                { text: 'Добрый вечер, %NAME%!', condition: () => timeOfDay === 'вечер' },
                { text: 'Привет, %NAME%!', condition: () => true },
                { text: 'Как дела, %NAME%?', condition: () => true },
                { text: 'Чем планируешь заняться сегодня, %NAME%?', condition: () => timeOfDay !== 'ночь' },
                { text: 'Рады тебя видеть, %NAME%!', condition: () => true },
                { text: 'С возвращением, %NAME%!', condition: () => true },
                { text: 'Приятной игры, %NAME%!', condition: () => true },
                { text: 'Сегодня отличный день для математики, %NAME%!', condition: () => true },
                { text: 'Надеюсь, ты готов к новым задачам, %NAME%!', condition: () => true },
            ];
            const suitable = allPhrases.filter(p => p.condition());
            const randomIndex = Math.floor(Math.random() * suitable.length);
            template = suitable[randomIndex].text;
            sessionStorage.setItem(greetingKey, template);
        }
        return template.replace('%NAME%', playerName);
    }

    // ---------- МОДАЛЬНОЕ ОКНО ИМЕНИ (изменено) ----------
    function showNameModal() {
        // Удаляем предыдущие окна имени
        document.querySelectorAll('.name-modal-overlay').forEach(el => el.remove());

        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay name-modal-overlay';  // добавили уникальный класс
        overlay.style.opacity = '1';
        overlay.style.visibility = 'visible';
        overlay.style.zIndex = '400';

        const modal = document.createElement('div');
        modal.className = 'modal-content';
        modal.style.maxWidth = '360px';
        modal.style.textAlign = 'center';
        modal.innerHTML = `
            <h2>Как тебя звать?</h2>
            <input type="text" id="playerNameInput" placeholder="Введи имя" maxlength="12" style="width:100%; padding:0.5rem; font-size:1rem; margin:1rem 0; border:1px solid #cfe2d3; border-radius:12px; text-align:center;" autocomplete="off" />
            <button id="saveNameBtn" class="modal-btn" style="margin-top:0.5rem;">Сохранить</button>
        `;
        overlay.appendChild(modal);
        document.body.appendChild(overlay);

        const input = document.getElementById('playerNameInput');
        const saveBtn = document.getElementById('saveNameBtn');

        // Очищаем поле ввода при открытии
        input.value = '';

        function saveName() {
            let name = input.value.trim();
            name = name.replace(/<[^>]*>/g, '').slice(0, 12);
            if (name === '') name = 'Игрок';
            localStorage.setItem('player_name', name);
            document.body.removeChild(overlay);
            // Обновляем приветствие, если открыто окно настроек
            if (modalGreeting) {
                modalGreeting.textContent = getGreeting();
            }
        }

        saveBtn.addEventListener('click', saveName);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                saveName();
            }
        });
        input.focus();
    }

    // ---------- ОТРИСОВКА СТРЕЛОК ----------
    function drawLinkArrows() {
        document.querySelectorAll('.link-arrow').forEach(el => el.remove());
        if (!links || links.length === 0) return;

        requestAnimationFrame(() => {
            const boardRect = gameBoard.getBoundingClientRect();
            const cells = gridContainer.children;

            links.forEach(link => {
                const mainCell = cells[link.mainIndex];
                const subCell = cells[link.subIndex];
                if (!mainCell || !subCell) return;

                const mainRect = mainCell.getBoundingClientRect();
                const subRect = subCell.getBoundingClientRect();

                const mainCenterX = mainRect.left + mainRect.width / 2 - boardRect.left;
                const mainCenterY = mainRect.top + mainRect.height / 2 - boardRect.top;
                const subCenterX = subRect.left + subRect.width / 2 - boardRect.left;
                const subCenterY = subRect.top + subRect.height / 2 - boardRect.top;

                const dx = subCenterX - mainCenterX;
                const dy = subCenterY - mainCenterY;
                const distance = Math.hypot(dx, dy);
                const angle = Math.atan2(dy, dx);

                const arrow = document.createElement('div');
                arrow.className = 'link-arrow';
                arrow.style.width = `${distance}px`;
                arrow.style.left = `${mainCenterX}px`;
                arrow.style.top = `${mainCenterY - 1}px`;
                arrow.style.transform = `rotate(${angle}rad)`;
                gameBoard.appendChild(arrow);
            });
        });
    }

    // ---------- РЕНДЕР ----------
    function renderGrid() {
        gridContainer.innerHTML = '';
        gridContainer.style.gridTemplateColumns = `repeat(${gridCols}, 1fr)`;

        for (let i = 0; i < cellConfig.length; i++) {
            const cell = cellConfig[i];
            const cellDiv = document.createElement('div');
            cellDiv.className = 'cell';
            if (cell.specialType) {
                if (cell.specialType.startsWith('imaginary')) {
                    cellDiv.classList.add('imaginary');
                } else {
                    cellDiv.classList.add(cell.specialType);
                }
            }

            const mainLink = links.find(l => l.mainIndex === i);
            const subLink = links.find(l => l.subIndex === i);
            if (mainLink) {
                cellDiv.classList.add('link-main');
                cellDiv.setAttribute('data-operator', mainLink.operator);
            }
            if (subLink) {
                cellDiv.classList.add('link-sub');
            }

            if (cell.type === 'global') {
                const span = document.createElement('span');
                span.className = 'mult2-text';
                const textMap = {
                    'mult2': '×2',
                    'target25i': '=25i',
                    'target25j': '=25j',
                    'target25k': '=25k',
                    'maxZeros3': '≤3(0)',
                    'maxZeros2': '≤2(0)',
                    'maxZerosI2': '≤2(0i)',
                    'pow2': '^2',
                    'pow3': '^3',
                    'cbrt': '∛',
                    'sqrt': '√',
                    'abs': '|x|',
                    'mult3': '×3'
                };
                span.textContent = textMap[cell.specialType] || cell.specialType;
                cellDiv.appendChild(span);
            } else if (cell.type === 'fixed') {
                const span = document.createElement('span');
                span.className = 'fixed-number';
                if (cell.specialType === 'blue') {
                    span.textContent = '#';
                } else if (cell.specialType && cell.specialType.startsWith('imaginary')) {
                    span.textContent = cell.value + cell.imagUnit;
                } else {
                    span.textContent = cell.value;
                }
                cellDiv.appendChild(span);
            } else if (cell.specialType === 'counter' || cell.specialType === 'counterNeg' || cell.specialType === 'counterAuto' || cell.specialType === 'counterAutoNeg') {
                const span = document.createElement('span');
                span.className = 'counter-display';
                span.textContent = cell.value;
                cellDiv.appendChild(span);
                cell.displaySpan = span;
            } else {
                const input = document.createElement('input');
                input.type = 'number';
                input.className = 'input-number';
                input.min = (cell.specialType === 'negative' || cell.specialType === 'prime') ? '' : '0';
                input.step = (currentLevel >= 15) ? 'any' : '1';
                if (cell.specialType === 'binary') {
                    input.placeholder = '0/1'; input.max = '1';
                } else if (cell.specialType === 'greater') {
                    input.placeholder = `> ${cell.threshold}`;
                } else if (cell.specialType === 'less') {
                    input.placeholder = `< ${cell.threshold}`;
                } else if (cell.specialType === 'fraction') {
                    input.placeholder = 'дробь';
                } else if (cell.specialType === 'negative') {
                    input.placeholder = 'минус';
                } else if (cell.specialType === 'even') {
                    input.placeholder = 'чёт';
                } else if (cell.specialType === 'odd') {
                    input.placeholder = 'нечёт';
                } else if (cell.specialType === 'prime') {
                    input.placeholder = 'П';
                } else if (cell.specialType === 'multiply') {
                    input.placeholder = `×${cell.specialArg}`;
                } else if (cell.specialType === 'power') {
                    input.placeholder = `^${cell.specialArg}`;
                } else if (cell.specialType === 'divide') {
                    input.placeholder = `÷${cell.specialArg}`;
                } else if (cell.specialType === 'root') {
                    input.placeholder = cell.specialRoot === 3 ? '∛' : '√';
                } else if (cell.specialType === 'logarithm') {
                    input.placeholder = `log(${cell.logArg})`;
                } else if (cell.specialType === 'trig') {
                    const funcMap = { sin: 'sin', cos: 'cos', tg: 'tg', ctg: 'ctg', asin: 'arcsin', acos: 'arccos', atg: 'arctg', actg: 'arcctg' };
                    input.placeholder = `${funcMap[cell.trigFunc]}(${cell.trigArg})`;
                } else if (cell.specialType === 'factorial') {
                    input.placeholder = 'n!';
                } else if (cell.specialType === 'composite') {
                    input.placeholder = 'С';
                } else if (cell.specialType && cell.specialType.startsWith('imaginary')) {
                    input.placeholder = 'm' + cell.imagUnit;
                } else {
                    input.placeholder = '?';
                }
                input.value = (cell.value !== null && cell.value !== undefined) ? cell.value : '';
                input.disabled = inputsDisabled;

                input.addEventListener('input', (function(idx) {
                    return function(e) {
                        if (inputsDisabled) return;
                        hideError();
                        const val = e.target.value.trim();
                        if (val === '') {
                            cellConfig[idx].value = null;
                        } else {
                            const num = parseFloat(val);
                            cellConfig[idx].value = isNaN(num) ? null : num;
                        }
                    };
                })(i));

                cellDiv.appendChild(input);
            }
            gridContainer.appendChild(cellDiv);
        }
        drawLinkArrows();
    }

    function updateLevelUI() {
        levelSpan.textContent = currentLevel;
        updateSkipButtonVisibility();
    }

    // ---------- СОХРАНЕНИЕ / ЗАГРУЗКА ----------
    function saveGameState() {
        try {
            localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify({
                level: currentLevel,
                startTime: gameStartTime,
                inputCounts,
                cellConfig: cellConfig.map(c => ({
                    type: c.type,
                    value: c.value,
                    specialType: c.specialType,
                    imagUnit: c.imagUnit,
                    maxCounter: c.maxCounter
                }))
            }));
        } catch(e) {}
    }

    function loadGameState() {
        try {
            const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
            if (!raw) return false;
            const state = JSON.parse(raw);
            if (state && typeof state.level === 'number') {
                currentLevel = state.level;
                gameStartTime = state.startTime || Date.now();
                inputCounts = state.inputCounts || {};
                const gen = generateLevel(currentLevel);
                if (state.cellConfig) {
                    for (let i = 0; i < gen.config.length; i++) {
                        const savedCell = state.cellConfig[i];
                        if (savedCell && (gen.config[i].specialType === 'counter' || gen.config[i].specialType === 'counterNeg' || gen.config[i].specialType === 'counterAuto' || gen.config[i].specialType === 'counterAutoNeg')) {
                            gen.config[i].value = savedCell.value ?? 0;
                        }
                    }
                }
                cellConfig = gen.config;
                gridRows = gen.rows;
                gridCols = gen.cols;
                links = gen.links || [];
                return true;
            }
        } catch(e) { localStorage.removeItem(LOCAL_STORAGE_KEY); }
        return false;
    }

    function resetGameData() {
        currentLevel = 1;
        const gen = generateLevel(1);
        cellConfig = gen.config;
        gridRows = gen.rows;
        gridCols = gen.cols;
        links = gen.links || [];
        gameStartTime = Date.now();
        inputCounts = {};
        applyTheme(1);
        saveGameState();
    }

    function applyGameStateToUI() {
        renderGrid();
        updateLevelUI();
        updateAdaptiveSizes();
    }

    // ---------- АНИМАЦИИ ДОСКИ ----------
    function abortSuccessAnimation() {
        if (successTimeout) { clearTimeout(successTimeout); successTimeout = null; }
        gameBoard.classList.remove('success-glow', 'exiting', 'entering');
        document.querySelectorAll('.link-arrow').forEach(el => el.remove());
        if (isTransitioning) {
            isTransitioning = false;
            setInputsDisabled(false);
            checkBtn.disabled = false;
            skipBtn.disabled = false;
        }
    }

    function advanceToNextLevel() {
        currentLevel++;
        sendEvent('level_up', { newLevel: currentLevel });
        const gen = generateLevel(currentLevel);
        cellConfig = gen.config;
        gridRows = gen.rows;
        gridCols = gen.cols;
        links = gen.links || [];
        applyTheme(currentLevel);
        renderGrid();
        updateLevelUI();
        updateAdaptiveSizes();
        drawLinkArrows();
        saveGameState();
    }

    function onAnimationEnd(e) {
        if (e.target !== gameBoard) return;
        document.querySelectorAll('.link-arrow').forEach(el => el.remove());

        if (gameBoard.classList.contains('fade-out')) {
            gameBoard.classList.remove('fade-out');
            resetGameData();
            applyGameStateToUI();
            void gameBoard.offsetWidth;
            gameBoard.classList.add('entering');
        } else if (gameBoard.classList.contains('exiting')) {
            gameBoard.classList.remove('exiting');
            advanceToNextLevel();
            void gameBoard.offsetWidth;
            requestAnimationFrame(() => {
                void gameBoard.offsetWidth;
                gameBoard.classList.add('entering');
            });
        } else if (gameBoard.classList.contains('entering')) {
            gameBoard.classList.remove('entering', 'success-glow');
            setInputsDisabled(false);
            isTransitioning = false;
            isResetting = false;
            isChecking = false;
            checkBtn.disabled = false;
            skipBtn.disabled = false;
            drawLinkArrows();
        }
    }

    function startSuccessAnimation() {
        isTransitioning = true;
        setInputsDisabled(true);
        checkBtn.disabled = true;
        skipBtn.disabled = true;
        gameBoard.classList.add('success-glow');

        const rect = gameBoard.getBoundingClientRect();
        burstParticles(rect.left + rect.width/2, rect.top + rect.height/2);

        successTimeout = setTimeout(() => {
            gameBoard.classList.remove('success-glow');
            document.querySelectorAll('.link-arrow').forEach(el => el.remove());
            gameBoard.classList.add('exiting');
            successTimeout = null;
        }, 3000);
    }

    function startSkipAnimation() {
        isTransitioning = true;
        setInputsDisabled(true);
        checkBtn.disabled = true;
        skipBtn.disabled = true;
        document.querySelectorAll('.link-arrow').forEach(el => el.remove());
        gameBoard.classList.add('exiting');
    }

    function startResetAnimation() {
        abortSuccessAnimation();
        isResetting = true;
        isTransitioning = false;
        setInputsDisabled(true);
        checkBtn.disabled = true;
        skipBtn.disabled = true;
        document.querySelectorAll('.link-arrow').forEach(el => el.remove());
        gameBoard.classList.add('fade-out');
    }

    // ---------- ПРОВЕРКА РЕШЕНИЯ ----------
    function anyModalActive() {
        return settingsModal.classList.contains('active') || resetConfirmModal.classList.contains('active');
    }

    function checkSolution() {
        if (isChecking || isTransitioning || isResetting || anyModalActive()) return;
        isChecking = true;
        checkBtn.disabled = true;
        skipBtn.disabled = true;

        const showError = (msg) => {
            showErrorMessage(msg);
            isChecking = false;
            checkBtn.disabled = false;
            skipBtn.disabled = false;
            return false;
        };

        try {
            for (let i = 0; i < cellConfig.length; i++) {
                const cell = cellConfig[i];
                if (cell.type === 'input' && cell.specialType !== 'counter' && cell.specialType !== 'counterNeg' && cell.specialType !== 'counterAuto' && cell.specialType !== 'counterAutoNeg' && (cell.value === null || isNaN(cell.value))) {
                    return showError("ошибка · заполните все пустые поля числами");
                }
            }

            for (const cell of cellConfig) {
                if (cell.type !== 'input' || !cell.specialType || cell.specialType.startsWith('imaginary') || cell.specialType === 'counter' || cell.specialType === 'counterNeg' || cell.specialType === 'counterAuto' || cell.specialType === 'counterAutoNeg') continue;
                const v = cell.value;
                if (cell.specialType === 'binary' && !(v === 0 || v === 1)) {
                    return showError("белая ячейка — только 0 или 1");
                }
                if (cell.specialType === 'greater' && !(v > cell.threshold)) {
                    return showError(`число должно быть больше ${cell.threshold}`);
                }
                if (cell.specialType === 'less' && !(v < cell.threshold)) {
                    return showError(`число должно быть меньше ${cell.threshold}`);
                }
                if (cell.specialType === 'fraction') {
                    if (v < 0) return showError("в оранжевую ячейку — положительное дробное");
                    if (Number.isInteger(v)) return showError("в оранжевую ячейку нужно дробное число");
                }
                if (cell.specialType === 'negative' && v >= 0) {
                    return showError("в фиолетовую ячейку — отрицательное число");
                }
                if (cell.specialType === 'even') {
                    if (!Number.isInteger(v)) return showError("в жёлтую ячейку — целое число");
                    if (v % 2 !== 0) return showError("в жёлтую ячейку — чётное число");
                }
                if (cell.specialType === 'odd') {
                    if (!Number.isInteger(v)) return showError("в сиреневую ячейку — целое число");
                    if (v % 2 === 0) return showError("в сиреневую ячейку — нечётное число");
                }
                if (cell.specialType === 'prime') {
                    if (!Number.isInteger(v) || v < 2) return showError("в чёрную ячейку — простое число");
                    if (!isPrime(v)) return showError("в чёрную ячейку — только простое число");
                }
                if (cell.specialType === 'composite') {
                    if (!Number.isInteger(v) || v < 4) return showError("в составную ячейку — целое число > 1, не простое");
                    if (isPrime(v)) return showError("в составную ячейку — число не должно быть простым");
                }
                if (cell.specialType === 'logarithm') {
                    if (!Number.isInteger(v) || v < 2) {
                        return showError("в логарифмическую ячейку — целое основание >1");
                    }
                }
                if (cell.specialType === 'factorial') {
                    if (!Number.isInteger(v) || v < 0) {
                        return showError("в факториальную ячейку — целое неотрицательное число");
                    }
                }
            }

            const complexValues = cellConfig.map(c => {
                const res = { real: 0, i: 0, j: 0, k: 0 };
                if (c.type === 'global') return res;
                if (c.specialType && c.specialType.startsWith('imaginary')) {
                    const val = c.value || 0;
                    const unit = c.imagUnit || 'i';
                    if (unit === 'i') res.i = val;
                    else if (unit === 'j') res.j = val;
                    else if (unit === 'k') res.k = val;
                } else {
                    res.real = c.value || 0;
                }
                return res;
            });

            for (let i = 0; i < cellConfig.length; i++) {
                const cell = cellConfig[i];
                if (cell.type === 'input' && cell.specialType && !cell.specialType.startsWith('imaginary') && cell.specialType !== 'counter' && cell.specialType !== 'counterNeg' && cell.specialType !== 'counterAuto' && cell.specialType !== 'counterAutoNeg') {
                    const raw = cell.value;
                    const val = applyCellTransformation(cell, raw, (errMsg) => { return showError(errMsg); });
                    if (isNaN(val)) return;
                    complexValues[i].real = val;
                }
            }

            const usedInLink = new Set();
            let linkReal = 0, linkI = 0, linkJ = 0, linkK = 0;
            for (const link of links) {
                const m = complexValues[link.mainIndex];
                const s = complexValues[link.subIndex];
                const getUnit = (v) => (v.i !== 0 ? 'i' : (v.j !== 0 ? 'j' : (v.k !== 0 ? 'k' : null)));
                const mUnit = getUnit(m);
                const sUnit = getUnit(s);

                if (link.operator === '+' || link.operator === '-') {
                    const sign = link.operator === '+' ? 1 : -1;
                    linkReal += m.real + sign * s.real;
                    linkI    += m.i    + sign * s.i;
                    linkJ    += m.j    + sign * s.j;
                    linkK    += m.k    + sign * s.k;
                } else if (link.operator === '*' || link.operator === '/') {
                    const bothReal = !mUnit && !sUnit;
                    const sameUnit = mUnit && sUnit && mUnit === sUnit;
                    const oneReal = (!mUnit && sUnit) || (mUnit && !sUnit);
                    if (!bothReal && !sameUnit && !oneReal) {
                        return showError("умножение/деление только для одинаковых мнимых единиц");
                    }
                    const unit = mUnit || sUnit || 'real';
                    const toComplex = (v, u) => u === 'i' ? [v.real, v.i] : u === 'j' ? [v.real, v.j] : u === 'k' ? [v.real, v.k] : [v.real, 0];
                    const [a, b] = toComplex(m, unit);
                    const [c, d] = toComplex(s, unit);
                    let resReal, resImag;
                    if (link.operator === '*') {
                        resReal = a * c - b * d;
                        resImag = a * d + b * c;
                    } else {
                        const denom = c * c + d * d;
                        if (denom === 0) return showError("деление на ноль в связи!");
                        resReal = (a * c + b * d) / denom;
                        resImag = (b * c - a * d) / denom;
                    }
                    linkReal += resReal;
                    if (unit === 'i') linkI += resImag;
                    else if (unit === 'j') linkJ += resImag;
                    else if (unit === 'k') linkK += resImag;
                }
                usedInLink.add(link.mainIndex);
                usedInLink.add(link.subIndex);
            }

            let totalReal = 0, totalI = 0, totalJ = 0, totalK = 0;
            for (let i = 0; i < complexValues.length; i++) {
                if (!usedInLink.has(i)) {
                    totalReal += complexValues[i].real;
                    totalI    += complexValues[i].i;
                    totalJ    += complexValues[i].j;
                    totalK    += complexValues[i].k;
                }
            }
            totalReal += linkReal;
            totalI    += linkI;
            totalJ    += linkJ;
            totalK    += linkK;

            // Глобальные пост-операции
            for (const cell of cellConfig) {
                if (cell.type !== 'global') continue;
                switch (cell.specialType) {
                    case 'mult2':
                        totalReal *= 2; totalI *= 2; totalJ *= 2; totalK *= 2; break;
                    case 'mult3':
                        totalReal *= 3; totalI *= 3; totalJ *= 3; totalK *= 3; break;
                    case 'pow2':
                        totalReal = totalReal * totalReal;
                        totalI = totalI * totalI;
                        totalJ = totalJ * totalJ;
                        totalK = totalK * totalK;
                        break;
                    case 'pow3':
                        totalReal = totalReal * totalReal * totalReal;
                        totalI = totalI * totalI * totalI;
                        totalJ = totalJ * totalJ * totalJ;
                        totalK = totalK * totalK * totalK;
                        break;
                    case 'sqrt':
                        if (totalReal < 0) return showError("квадратный корень из отрицательного числа");
                        totalReal = Math.sqrt(totalReal);
                        if (totalI !== 0 || totalJ !== 0 || totalK !== 0) return showError("квадратный корень только для действительных чисел");
                        break;
                    case 'cbrt':
                        totalReal = Math.cbrt(totalReal);
                        if (totalI !== 0 || totalJ !== 0 || totalK !== 0) return showError("кубический корень только для действительных чисел");
                        break;
                    case 'abs':
                        totalReal = Math.abs(totalReal);
                        totalI = Math.abs(totalI);
                        totalJ = Math.abs(totalJ);
                        totalK = Math.abs(totalK);
                        break;
                }
            }

            const targetI = cellConfig.some(c => c.type === 'global' && c.specialType === 'target25i') ? 25 : 0;
            const targetJ = cellConfig.some(c => c.type === 'global' && c.specialType === 'target25j') ? 25 : 0;
            const targetK = cellConfig.some(c => c.type === 'global' && c.specialType === 'target25k') ? 25 : 0;

            let realZeroCount = 0, imagZeroCount = 0;
            for (let i = 0; i < cellConfig.length; i++) {
                if (cellConfig[i].type === 'global') continue;
                if (Math.abs(complexValues[i].real) < 0.001) realZeroCount++;
                if (Math.abs(complexValues[i].i) < 0.001) imagZeroCount++;
                if (Math.abs(complexValues[i].j) < 0.001) imagZeroCount++;
                if (Math.abs(complexValues[i].k) < 0.001) imagZeroCount++;
            }

            if (cellConfig.some(c => c.type === 'global' && c.specialType === 'maxZeros3')) {
                if (realZeroCount > 3) return showError(`не более 3 нулей среди действительных чисел (сейчас ${realZeroCount})`);
            }
            if (cellConfig.some(c => c.type === 'global' && c.specialType === 'maxZeros2')) {
                if (realZeroCount > 2) return showError(`не более 2 нулей среди действительных чисел (сейчас ${realZeroCount})`);
            }
            if (cellConfig.some(c => c.type === 'global' && c.specialType === 'maxZerosI2')) {
                if (imagZeroCount > 2) return showError(`не более 2 нулей среди мнимых чисел (сейчас ${imagZeroCount})`);
            }

            cellConfig.forEach(c => {
                if (c.type === 'input' && c.value !== null && Number.isInteger(c.value) && c.value >= 0 && !(c.specialType && c.specialType.startsWith('imaginary'))) {
                    registerNumber(c.value);
                }
            });
            saveGameState();

            if (Math.abs(totalI - targetI) > 0.001) {
                return showError(`i-часть должна быть ${targetI} (сейчас ${totalI.toFixed(1)})`);
            }
            if (Math.abs(totalJ - targetJ) > 0.001) {
                return showError(`j-часть должна быть ${targetJ} (сейчас ${totalJ.toFixed(1)})`);
            }
            if (Math.abs(totalK - targetK) > 0.001) {
                return showError(`k-часть должна быть ${targetK} (сейчас ${totalK.toFixed(1)})`);
            }

            if (Math.abs(totalReal - TARGET) < 0.001) {
                hideError();
                isChecking = false;
                sendEvent('check_success');
                startSuccessAnimation();
            } else {
                sendEvent('check_fail', { total: totalReal.toFixed(1) });
                showErrorMessage(`неверно · сумма = ${totalReal.toFixed(1)}, нужно ${TARGET}`);
            }
        } catch (err) {
            console.error(err);
            showErrorMessage("внутренняя ошибка при проверке");
        } finally {
            if (!isTransitioning && !isResetting) {
                isChecking = false;
                checkBtn.disabled = false;
                skipBtn.disabled = false;
            }
        }
    }

    // ---------- ПРОПУСК УРОВНЯ ----------
    function skipLevel() {
        if (isChecking || isTransitioning || isResetting || anyModalActive()) return;
        hideError();
        sendEvent('skip');
        startSkipAnimation();
    }

    // ---------- МОДАЛЬНЫЕ ОКНА ----------
    function formatTime(ms) {
        const sec = Math.floor(ms / 1000);
        return `${String(Math.floor(sec/60)).padStart(2,'0')}:${String(sec%60).padStart(2,'0')}`;
    }

    function updateModalProgress() {
        modalLevel.textContent = currentLevel;
        modalTime.textContent = formatTime(Date.now() - gameStartTime);
        modalFavorite.textContent = getFavoriteNumber();
        if (modalGreeting) {
            modalGreeting.textContent = getGreeting();
        }
    }

    function openSettingsModal() {
        updateModalProgress();
        settingsModal.classList.add('active');
        if (modalUpdateInterval) clearInterval(modalUpdateInterval);
        modalUpdateInterval = setInterval(updateModalProgress, 1000);
    }

    function closeSettingsModal() {
        settingsModal.classList.remove('active');
        if (modalUpdateInterval) { clearInterval(modalUpdateInterval); modalUpdateInterval = null; }
    }

    function openResetConfirmModal() {
        targetAngle = Math.floor(Math.random() * 360);
        targetAngleDisplay.textContent = targetAngle + '°';
        currentAngle = 0;
        rotatableSquare.style.transform = `rotate(0deg)`;
        currentAngleDisplay.textContent = '0°';
        confirmResetBtn.disabled = true;
        resetConfirmModal.classList.add('active');
        checkAngle();
    }

    function closeResetConfirmModal() {
        resetConfirmModal.classList.remove('active');
        isRotating = false;
    }

    function checkAngle() {
        const diff = Math.abs(((currentAngle % 360 + 360) % 360) - targetAngle);
        confirmResetBtn.disabled = Math.min(diff, 360 - diff) > ROTATION_TOLERANCE;
    }

    // ---------- СБРОС ПРОГРЕССА (изменено) ----------
    function performReset() {
        closeResetConfirmModal();
        closeSettingsModal();
        hideError();
        sendEvent('reset');                         // сначала отправляем событие (имя ещё есть)
        localStorage.removeItem('player_name');     // потом удаляем
        startResetAnimation();

        document.querySelectorAll('.name-modal-overlay').forEach(el => el.remove());

        setTimeout(() => {
            if (!localStorage.getItem('player_name')) {
                showNameModal();
            }
        }, 1200);
    }

    // ---------- ПРАВИЛА ----------
    function openRulesModal() {
        rulesContent.innerHTML = getFullRulesText();
        rulesModal.classList.add('active');
    }

    function closeRulesModal() {
        rulesModal.classList.remove('active');
    }

    // ---------- ЭКСПОРТ / ИМПОРТ ----------
    function exportProgress() {
        const state = {
            level: currentLevel,
            startTime: gameStartTime,
            timestamp: Date.now()
        };
        const defaultName = `sum25_progress_level${currentLevel}`;
        const fileName = prompt('Введите имя файла для экспорта (без расширения):', defaultName);
        if (fileName === null) return;
        const finalName = fileName.trim() === '' ? defaultName : fileName.trim();
        const blob = new Blob([JSON.stringify(state, null, 2)], {type: 'application/json'});
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${finalName}.json`;
        a.click();
        URL.revokeObjectURL(url);
    }

    function importProgress() {
        importFileInput.click();
    }

    importFileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const data = JSON.parse(e.target.result);
                if (typeof data.level === 'number' && data.startTime) {
                    currentLevel = data.level;
                    gameStartTime = data.startTime;
                    const gen = generateLevel(currentLevel);
                    cellConfig = gen.config;
                    gridRows = gen.rows;
                    gridCols = gen.cols;
                    links = gen.links || [];
                    applyTheme(currentLevel);
                    renderGrid();
                    updateLevelUI();
                    updateAdaptiveSizes();
                    saveGameState();
                    closeSettingsModal();
                } else {
                    showErrorMessage('Неверный формат файла');
                }
            } catch (err) {
                showErrorMessage('Ошибка чтения файла');
            }
        };
        reader.readAsText(file);
        importFileInput.value = '';
    });

    // ---------- ПОВОРОТ КВАДРАТА ----------
    function getAngleFromEvent(e, rect) {
        const cx = rect.left + rect.width/2, cy = rect.top + rect.height/2;
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        return Math.atan2(clientY - cy, clientX - cx) * 180 / Math.PI;
    }

    function startRotation(e) {
        e.preventDefault();
        if (isResetting || isTransitioning) return;
        const rect = rotatableSquare.getBoundingClientRect();
        isRotating = true;
        rotationBaseAngle = currentAngle;
        rotationStart = getAngleFromEvent(e, rect);
        rotatableSquare.style.cursor = 'grabbing';
    }

    function doRotate(e) {
        if (!isRotating) return;
        e.preventDefault();
        const rect = rotatableSquare.getBoundingClientRect();
        const delta = getAngleFromEvent(e, rect) - rotationStart;
        currentAngle = ((rotationBaseAngle + delta) % 360 + 360) % 360;
        rotatableSquare.style.transform = `rotate(${currentAngle}deg)`;
        currentAngleDisplay.textContent = Math.round(currentAngle) + '°';
        checkAngle();
    }

    function stopRotation() {
        if (isRotating) { isRotating = false; rotatableSquare.style.cursor = 'grab'; }
    }

    rotatableSquare.addEventListener('mousedown', startRotation);
    rotatableSquare.addEventListener('touchstart', startRotation, {passive: false});
    window.addEventListener('mousemove', doRotate);
    window.addEventListener('touchmove', doRotate, {passive: false});
    window.addEventListener('mouseup', stopRotation);
    window.addEventListener('touchend', stopRotation);

    // ---------- ЧАСТИЦЫ ----------
    const canvas = document.getElementById('particlesCanvas');
    let ctx = canvas.getContext('2d');
    let particles = [], animFrame;

    function resizeCanvas() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }

    function initParticles() {
        particles = [];
        for (let i = 0; i < 65; i++) {
            particles.push({
                x: Math.random() * canvas.width,
                y: Math.random() * canvas.height,
                radius: Math.random() * 5 + 1.5,
                dx: (Math.random() - 0.5) * 0.45,
                dy: (Math.random() - 0.5) * 0.45,
                color: `rgba(80,110,75,${Math.random()*0.3+0.1})`,
                life: null
            });
        }
    }

    function burstParticles(x, y) {
        for (let i = 0; i < 50; i++) {
            const angle = Math.random() * Math.PI*2;
            const speed = Math.random() * 8 + 4;
            particles.push({
                x, y,
                radius: Math.random()*6+2,
                dx: Math.cos(angle)*speed,
                dy: Math.sin(angle)*speed,
                color: `rgba(100,180,100,${Math.random()*0.7+0.3})`,
                life: 1.0
            });
        }
    }

    function drawParticles() {
        if (!ctx) return;
        ctx.clearRect(0,0,canvas.width,canvas.height);
        const bgColor = getComputedStyle(document.body).backgroundColor;
        ctx.fillStyle = bgColor;
        ctx.fillRect(0,0,canvas.width,canvas.height);

        const dt = 1/60;
        for (let i = particles.length-1; i >=0; i--) {
            const p = particles[i];
            if (p.life !== null) {
                p.life -= dt;
                if (p.life <= 0) { particles.splice(i,1); continue; }
                p.radius *= 0.995;
            }
            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(0.5, p.radius), 0, Math.PI*2);
            ctx.fillStyle = p.color;
            ctx.fill();
            p.x += p.dx; p.y += p.dy;
            if (p.life === null) {
                if (p.x < -20) p.x = canvas.width+20;
                if (p.x > canvas.width+20) p.x = -20;
                if (p.y < -20) p.y = canvas.height+20;
                if (p.y > canvas.height+20) p.y = -20;
            } else if (p.x < -50 || p.x > canvas.width+50 || p.y < -50 || p.y > canvas.height+50) {
                particles.splice(i,1);
            }
        }
        animFrame = requestAnimationFrame(drawParticles);
    }

    function startBackground() {
        resizeCanvas();
        initParticles();
        drawParticles();
        window.addEventListener('resize', () => {
            resizeCanvas();
            initParticles();
            drawLinkArrows();
        });
    }

    // ---------- Глобальные события для счётчиков ----------
    function handleGlobalCounterEvent() {
        if (isTransitioning || isResetting || inputsDisabled) return;
        let changed = false;
        for (const cell of cellConfig) {
            if (cell.specialType === 'counter' || cell.specialType === 'counterNeg') {
                const max = cell.maxCounter;
                if (cell.specialType === 'counter') {
                    cell.value = (cell.value + 1) % max;
                } else {
                    if (cell.value > -max) {
                        cell.value = cell.value - 1;
                    } else {
                        cell.value = 0;
                    }
                }
                if (cell.displaySpan) {
                    cell.displaySpan.textContent = cell.value;
                }
                changed = true;
            }
        }
        if (changed) saveGameState();
    }

    function tickAutoCounters() {
        if (isTransitioning || isResetting || anyModalActive()) return;
        let changed = false;
        for (const cell of cellConfig) {
            if (cell.specialType === 'counterAuto' || cell.specialType === 'counterAutoNeg') {
                const max = cell.maxCounter;
                if (cell.specialType === 'counterAuto') {
                    cell.value = (cell.value + 1) % max;
                } else {
                    if (cell.value > -max) {
                        cell.value = cell.value - 1;
                    } else {
                        cell.value = 0;
                    }
                }
                if (cell.displaySpan) {
                    cell.displaySpan.textContent = cell.value;
                }
                changed = true;
            }
        }
        if (changed) saveGameState();
    }

    // ---------- ИНИЦИАЛИЗАЦИЯ ----------
    function initGame() {
        // Показываем модальное окно имени, если нет сохранённого имени
        if (!localStorage.getItem('player_name')) {
            showNameModal();
        }

        if (!loadGameState()) {
            const gen = generateLevel(1);
            cellConfig = gen.config;
            gridRows = gen.rows;
            gridCols = gen.cols;
            links = gen.links || [];
            gameStartTime = Date.now();
            inputCounts = {};
            applyTheme(1);
            saveGameState();
        } else {
            applyTheme(currentLevel);
        }
        renderGrid();
        updateLevelUI();
        updateAdaptiveSizes();
        gameBoard.addEventListener('animationend', onAnimationEnd);
        drawLinkArrows();

        document.addEventListener('click', handleGlobalCounterEvent);
        document.addEventListener('keydown', (e) => {
            if (e.key >= '0' && e.key <= '9') {
                handleGlobalCounterEvent();
            }
        });

        if (autoCounterInterval) clearInterval(autoCounterInterval);
        autoCounterInterval = setInterval(tickAutoCounters, 1000);

        sendEvent('open');
    }

    window.addEventListener('beforeunload', () => {
        sendEvent('close');
    });

    // ---------- ОБРАБОТЧИКИ КНОПОК ----------
    settingsBtn.addEventListener('click', openSettingsModal);
    closeSettingsBtn.addEventListener('click', closeSettingsModal);
    settingsModal.addEventListener('click', e => { if (e.target === settingsModal) closeSettingsModal(); });

    resetProgressBtn.addEventListener('click', () => {
        closeSettingsModal();
        openResetConfirmModal();
    });

    cancelResetBtn.addEventListener('click', closeResetConfirmModal);
    resetConfirmModal.addEventListener('click', e => { if (e.target === resetConfirmModal) closeResetConfirmModal(); });
    confirmResetBtn.addEventListener('click', () => { if (!confirmResetBtn.disabled) performReset(); });

    openRulesBtn.addEventListener('click', openRulesModal);
    closeRulesBtn.addEventListener('click', closeRulesModal);
    rulesModal.addEventListener('click', e => { if (e.target === rulesModal) closeRulesModal(); });

    exportProgressBtn.addEventListener('click', exportProgress);
    importProgressBtn.addEventListener('click', importProgress);

    document.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !isChecking && !isTransitioning && !isResetting && !anyModalActive()) {
            e.preventDefault();
            checkSolution();
        }
    });

    checkBtn.addEventListener('click', checkSolution);
    skipBtn.addEventListener('click', skipLevel);

    initGame();
    startBackground();
})();
