/* Shared by the full site and the ES5 fallback. */
(function () {
  var DAY_MS = 86400000;
  var SHANGHAI_OFFSET = 8 * 3600000;
  var FIELDS = "id,name,starts_at,ends_at,greeting";
  var PREFERENCE_KEY = "homeworkshower.holiday-theme";
  var SVG_NS = "http://www.w3.org/2000/svg";
  var script = typeof document !== "undefined" && (document.currentScript ||
    document.querySelector('script[src*="assets/holidays.js"]'));
  var pageSource = script && script.src.match(/^(.*\/)assets\/holidays\.js(\?[^#]*)?$/);
  var icons = {
    fireworks: "M12 2v5m0 10v5M2 12h5m10 0h5M5 5l3 3m8 8 3 3m0-14-3 3m-8 8-3 3",
    couplet: "M5 4h4v16H5zm10 0h4v16h-4zM3 4h8m2 0h8M3 20h8m2 0h8M7 8v3m0 3v2m10-8v3m0 3v2",
    knot: "m12 3 9 9-9 9-9-9Zm-5 5 9 9m-8-1 9-9M9 2v4m6-4v4m-6 12v4m6-4v4",
    lantern: "M9 3h6m-3 0v3m-3 12h6m-3 0v4M8 6h8a5 5 0 0 1 0 12H8A5 5 0 0 1 8 6Zm2 0c-2 3-2 9 0 12m4-12c2 3 2 9 0 12",
    leaf: "M20 4c-2 2-10 0-14 4a6 6 0 0 0 8 9c5-4 5-9 6-13ZM4 20l9-9",
    boat: "M2 13h20l-4 6H6Zm9 0V3l6 7h-6M3 22h18",
    moon: "M18 12a7 7 0 1 0-13 3m4 4h12m-18-3h12m1 0h4m-13 6h10",
    constellation: "m4 18 7-11 8 7m-8-11v8M7 7h8m4 4v6m-3-3h6M4 15v6m-3-3h6",
    summit: "m2 19 7-12 4 7 3-5 6 10Zm7-12V4m0 0 6-1v4L9 8",
    letter: "M3 6h18v13H3zm0 0 9 8 9-8M3 19l6-7m12 7-6-7",
    egg: "M20 15a8 8 0 0 1-16 0c0-4 3.6-12 8-12s8 8 8 12Zm-15-1 3 2 4-3 4 3 3-2",
    flower: "M12 10c-4-6-8-1-4 2-5 3-1 7 4 2 5 5 9 1 4-2 4-3 0-8-4-2Zm0 5v7m0-3 4-2",
    sun: "M12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10ZM12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2m0-16-2 2M6 18l-2 2",
    blocks: "M3 12h8v8H3zm10 2 5-9 5 9ZM6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
    book: "M12 6c-3-2-6-3-10-2v14c4-1 7 0 10 2 3-2 6-3 10-2V4c-4-1-7 0-10 2Zm0 0v14",
    flag: "M5 22V3m0 1c5-5 9 4 15 0v11c-6 4-10-5-15 0",
    terminal: "M2 5h20v14H2zm4 4 4 3-4 3m7 0h5",
    circuit: "m7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18",
    pumpkin: "M12 5c0-2 1-3 3-3m-3 5c-6-4-10 0-10 6 0 5 4 8 10 7 6 1 10-2 10-7 0-6-4-10-10-6Zm-5 5h1m8 0h1m-9 4 4 2 4-2",
    tree: "m12 2 5 6h-3l5 6h-4l5 5H4l5-5H5l5-6H7Zm0 17v3",
    candle: "M7 13h10v8H7zm-3 8h16m-8-8v-2m0-1c-5 0-3-4 0-8 3 4 5 8 0 8Z",
    tie: "m8 3 4 2 4-2 2 4-6 3-6-3zm2 6-2 9 4 3 4-3-2-9",
    oak: "M12 22v-5m0 1c-8 1-10-4-6-5-4-4 0-7 3-4-1-8 7-8 6 0 3-3 7 0 3 4 4 1 2 6-6 5Z",
    exam: "M5 5h14v16H5Zm3-3v6m8-6v6M5 10h14m-11 5 3 3 5-5"
  };

  function event(id, name, greeting, seed, ink, night, icon) {
    return { id: id, name: name, greeting: greeting, seed: seed, ink: ink, night: night, icon: icon };
  }

  var lunar = [
    event("eve", "除夕", "岁岁常欢愉，万事皆胜意。", "#B24432", "#8F2A18", "#FFB4A6", "couplet"),
    event("spring", "春节", "新春快乐，愿新的一年平安顺遂、学有所成！", "#C13A43", "#992333", "#FFB3B9", "knot"),
    event("lantern", "元宵节", "花灯映月，元宵安康。", "#BD6621", "#874610", "#FFBA83", "lantern"),
    event("qingming", "清明节", "清明时节，慎终追远，寄托思念。", "#50826D", "#2E614D", "#A0D5BD", "leaf"),
    event("dragon-boat", "端午节", "端午安康，愿你平安顺遂。", "#269179", "#1C6151", "#93DAC3", "boat"),
    event("qixi", "七夕节", "愿珍重的人都在身边，愿美好的心意都有回响。", "#7C5BB0", "#60418D", "#D7BFFF", "constellation"),
    event("mid-autumn", "中秋节", "月圆人团圆，祝你中秋快乐！", "#AB7624", "#79500D", "#EFC27B", "moon"),
    event("double-ninth", "重阳节", "秋高气爽，愿你和家人安康。", "#997026", "#6D5119", "#EBC689", "summit")
  ];

  var chineseDates = {
    "05-01": event("labour", "劳动节", "向认真努力的人致敬，劳动节快乐！", "#A46830", "#825022", "#FABB81", "sun"),
    "06-01": event("childrens", "儿童节", "保持好奇，尽情快乐。儿童节快乐！", "#AD7722", "#795015", "#F5C674", "blocks"),
    "09-10": event("teachers", "教师节", "感谢每一位老师的陪伴与教导，教师节快乐！", "#3F8194", "#235D70", "#A6D9EC", "book"),
    "10-01": event("national", "国庆节", "祝大家国庆快乐，平安顺遂。", "#BD4335", "#9D3327", "#FFB4A6", "flag")
  };
  var internationalDates = {
    "01-01": event("new-year", "元旦", "新年快乐，新的一年也要继续闪闪发光。", "#3187A5", "#1D5F77", "#9DD6EE", "fireworks"),
    "02-14": event("valentine", "情人节", "愿每一份真诚的心意都被温柔以待。", "#C15176", "#943659", "#FFB0CD", "letter"),
    "10-31": event("halloween", "万圣节", "给今天加一点奇思妙想，祝你万圣节快乐！", "#C46125", "#924419", "#FFB68F", "pumpkin"),
    "12-24": event("christmas-eve", "平安夜", "愿你今晚平安温暖，收获好心情。", "#AE4C56", "#873B47", "#F8B2B8", "candle"),
    "12-25": event("christmas", "圣诞节", "圣诞快乐！愿今天充满温暖与惊喜。", "#26836D", "#246353", "#8DD6BB", "tree")
  };

  var easter = event("easter", "复活节", "愿新的开始带来希望与好心情。", "#5F8D3C", "#466727", "#B9D993", "egg");
  var mothers = event("mothers", "母亲节", "感谢每一份温柔的照顾，祝妈妈们节日快乐。", "#B05683", "#893963", "#EEB0D1", "flower");
  var fathers = event("fathers", "父亲节", "谢谢一直在身后的支持，祝爸爸们节日快乐。", "#597BAC", "#355A8A", "#B6D0FB", "tie");
  var programmers = event("programmers", "国际程序员节", "第 256 天，祝每一位写代码的人节日快乐！", "#36817F", "#225F5D", "#92D5D2", "circuit");
  var programmers1024 = event("programmers-1024", "1024 程序员节", "愿灵感不断，代码一次跑通。1024 快乐！", "#397D55", "#2F6042", "#A0D9B1", "terminal");
  var thanksgiving = event("thanksgiving", "感恩节", "谢谢一路上互相帮助的人，祝你感恩节快乐。", "#B16A42", "#804A2D", "#F5BA9B", "oak");
  var exam = event("exam", "", "", "#5071A2", "#365888", "#A8C8FC", "exam");

  function term(id, name, season, motion, colors, greeting, path) {
    icons[id] = path;
    var item = event(id, name, greeting, colors[0], colors[1], colors[2], id);
    item.season = season;
    item.motion = motion;
    return item;
  }

  // The order matches the packed solar terms, from the first of January's terms.
  var solarTerms = [
    term("minor-cold", "小寒", "winter", "snow", ["#678AAA", "#365979", "#B8D9F2"], "小寒到了，记得添衣保暖。",
      "M12 3v18M4 7l16 10M4 17 20 7m-11-1 3 3 3-3m-6 12 3-3 3 3"),
    term("major-cold", "大寒", "winter", "snow", ["#626FA7", "#3D4978", "#CBD2FF"], "大寒至，愿你安然度过岁末最冷的几日。",
      "m12 2 7 5v10l-7 5-7-5V7zm0 0v20M5 7l14 10M5 17 19 7M9 4l3 3 3-3"),
    term("start-of-spring", "立春", "spring", "rise", ["#6C8F43", "#435E26", "#C5E197"], "春天起笔，愿万物有新意。",
      "M12 22v-9m0 2c0-7 3-10 9-10 0 6-3 9-9 10Zm0 1C6 16 3 12 3 8c5 0 9 3 9 8Z"),
    term("rain-water", "雨水", "spring", "rain", ["#378C98", "#25616C", "#9BDAE3"], "雨水润物，愿你也迎来新的生机。",
      "M12 2S7 9 7 12a5 5 0 0 0 10 0c0-3-5-10-5-10ZM3 19l2-3m14 4 2-3m-9 5 1-3"),
    term("awakening-of-insects", "惊蛰", "spring", "rise", ["#758F34", "#4F641C", "#D4E38E"], "一声春雷，叫醒藏了一冬的生机。",
      "m13 2-8 11h6l-1 9 9-12h-6l0-8ZM3 5l2 2m14 12 2 2"),
    term("spring-equinox", "春分", "spring", "drift", ["#B46A85", "#813F59", "#F6BAD2"], "春色正好，昼夜各半。",
      "M5 16a7 7 0 1 1 14 0M2 16h20M12 3v3m-7 1 2 3m10 0 2-3M6 20h12"),
    lunar[3],
    term("grain-rain", "谷雨", "spring", "rain", ["#588E66", "#325E3F", "#ACE0B4"], "雨生百谷，愿每一份用心都有收获。",
      "M11 22V9m0 10c-3-1-5-3-5-6 3 0 5 2 5 6Zm0-4c3-1 5-3 5-6-3 0-5 2-5 6Zm-7-8 2-3m11 1 2-3m2 11 2-3"),
    term("start-of-summer", "立夏", "summer", "rise", ["#309685", "#246557", "#9DE2CE"], "清风入夏，愿好心情慢慢延长。",
      "M12 21v-4M3 11c4-7 14-7 18 0-4 6-14 6-18 0Zm3 0h12m-6-7V2"),
    term("grain-buds", "小满", "summer", "drift", ["#8D853E", "#665918", "#E7D588"], "小满未满，日子还有慢慢变好的余地。",
      "M12 22V3m0 14c-5 0-7-3-7-6 4 0 7 2 7 6Zm0-3c5 0 7-3 7-6-4 0-7 2-7 6Zm0-5C8 8 7 6 7 3c3 0 5 2 5 6Z"),
    term("grain-in-ear", "芒种", "summer", "drift", ["#AD8233", "#75551D", "#F1D286"], "忙里播种，静待收获。",
      "M12 22V2m0 17-6-5m6 2 6-5m-6 2L6 8m6 2 6-5m-6 2L9 3"),
    term("summer-solstice", "夏至", "summer", "rise", ["#AA6239", "#7A3F28", "#F8BB8E"], "白昼最长，把光留给想做的事。",
      "M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 1v4m0 14v4M1 12h4m14 0h4M4 4l3 3m10 10 3 3m0-16-3 3M7 17l-3 3"),
    term("minor-heat", "小暑", "summer", "breeze", ["#4189AD", "#2C5C77", "#A4D8F6"], "暑意渐起，给自己留一点清凉。",
      "M3 8h11c4 0 4-5 0-5m-9 9h14c4 0 4 6 0 6m-16-2h7c3 0 3 4 0 4"),
    term("major-heat", "大暑", "summer", "rise", ["#C26A42", "#863F26", "#FFC29C"], "暑热最盛，记得喝水，也记得歇一歇。",
      "M12 22a7 7 0 0 0 7-7c0-4-3-7-6-11 0 5-2 6-3 8L8 9c-2 3-3 5-3 7 0 3 3 6 7 6Zm0 0c-3-2-2-5 0-7 3 3 3 5 0 7Z"),
    term("start-of-autumn", "立秋", "autumn", "drift", ["#A17543", "#704421", "#F2CA97"], "第一缕秋风到了，愿你收下一点清爽。",
      "M4 20c4-7 9-11 15-15M20 3c-2 13-7 14-14 13 0-8 6-11 14-13Zm-10 9V8m3 1h4"),
    term("end-of-heat", "处暑", "autumn", "breeze", ["#618C8C", "#3C6164", "#AEDAD5"], "暑气渐退，风里开始有秋意。",
      "M3 9h14c5 0 5-6 0-6m-14 10h8c5 0 5 7 0 7m4-4h6"),
    term("white-dew", "白露", "autumn", "drift", ["#6190A6", "#325B71", "#BDE1EE"], "白露凝珠，早晚添件薄衣。",
      "M9 3S4 9 4 12a5 5 0 0 0 10 0c0-3-5-9-5-9Zm9 9s-3 4-3 6a3 3 0 1 0 6 0c0-2-3-6-3-6Z"),
    term("autumn-equinox", "秋分", "autumn", "drift", ["#B98035", "#794D16", "#F7D395"], "秋色平分，愿忙碌与安闲各得其所。",
      "M2 12h20M5 12a7 7 0 0 1 14 0M5 12a7 7 0 0 0 14 0M12 3v3m0 12v3"),
    term("cold-dew", "寒露", "autumn", "rain", ["#6979A1", "#404E72", "#C3CFFA"], "露气渐寒，愿你一日比一日温暖。",
      "M11 4S5 11 5 14a6 6 0 0 0 12 0c0-3-6-10-6-10Zm7-2v6m-3-3h6m-11 9-2 2"),
    term("frost-descent", "霜降", "autumn", "snow", ["#827AA7", "#554970", "#DCD0F6"], "霜落草木，愿一盏暖灯伴你归家。",
      "M12 2v20M2 12h20M5 5l14 14M5 19 19 5m-10 0 3 3 3-3m-6 14 3-3 3 3"),
    term("start-of-winter", "立冬", "winter", "drift", ["#4B8283", "#2B585A", "#9FD8D8"], "冬天来了，愿你有暖衣，也有暖意。",
      "M12 2 3 11h18Zm0 9v11m-5-8-3 4m13-4 3 4M8 22h8"),
    term("minor-snow", "小雪", "winter", "snow", ["#658DBC", "#3B5D88", "#C6E0FF"], "小雪初至，愿你安暖过冬。",
      "M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7m-11.2-3 2.5 2.5L14.5 4m-5 16 2.5-2.5 2.5 2.5"),
    term("major-snow", "大雪", "winter", "snow", ["#4774A9", "#254C7A", "#ACD8FF"], "大雪时节，风雪再大，也记得为自己留一点暖意。",
      "M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 3l3 3 3-3m-6 18 3-3 3 3M4 5l1 4-4 1m19-5-1 4 4 1M4 19l1-4-4-1m19 5-1-4 4-1"),
    term("winter-solstice", "冬至", "winter", "rise", ["#736594", "#55446F", "#DFC5F5"], "冬至过后，白昼一点一点变长。",
      "M3 12h18l-3 7H6Zm3 7h12M8 9c-2-2 2-3 0-6m4 6c-2-2 2-3 0-6m4 6c-2-2 2-3 0-6"),
  ];

  function values(record) {
    return Object.keys(record).map(function (key) { return record[key]; });
  }

  var options = lunar.concat(values(chineseDates), values(internationalDates),
    [easter, mothers, fathers, thanksgiving, programmers, programmers1024],
    solarTerms.filter(function (item) { return item.id !== "qingming"; }));
  var byId = Object.create(null);
  options.forEach(function (item) { byId[item.id] = item; });

  var decor = {
    eve: ["couplet", "且将新火试新茶", "喜把春声留旧岁", "守岁"],
    spring: ["couplet", "满案书声贺岁欢", "一帘春色开新卷", "迎春"],
    lantern: ["lantern", "花灯千盏", "人月两圆", "上元"],
    qingming: ["ink", "一川烟雨", "岁岁清明"],
    "dragon-boat": ["water", "一叶青粽", "两岸竞舟"],
    qixi: ["night", "星河有渡", "灯火可亲"],
    "mid-autumn": ["night", "清辉满窗", "今夜月明"],
    "double-ninth": ["woodcut", "秋山高远", "登高看云"],
    "new-year": ["bunting", "旧岁翻页", "新章初启"],
    valentine: ["paper", "见字如面", "此心郑重"],
    labour: ["workshop", "双手有光", "躬耕有获"],
    childrens: ["bunting", "积木城堡", "奇想乐园"],
    teachers: ["paper", "一案春风", "桃李成蹊"],
    national: ["bunting", "山河锦绣", "万家共庆"],
    "programmers-1024": ["terminal", "> run", "0x0400", "1024"],
    programmers: ["terminal", "$ build", "day 0x100", "256"],
    halloween: ["night", "南瓜点灯", "夜访奇境"],
    "christmas-eve": ["lantern", "窗前烛火", "今夜平安", "平安"],
    christmas: ["evergreen", "松枝与铃", "冬日赠礼"],
    easter: ["sunroom", "新芽破土", "彩蛋寻春"],
    mothers: ["paper", "花寄长念", "岁月温柔"],
    fathers: ["workshop", "山在身后", "稳步向前"],
    thanksgiving: ["woodcut", "满桌丰盈", "谢意长存"],
    exam: ["paper", "静心审题", "从容落笔"],
    "minor-cold": ["frost", "寒窗有光", "小寒添衣"],
    "major-cold": ["frost", "岁末冰霜", "一炉冬暖"],
    "start-of-spring": ["ink", "新芽破笔", "春自此开"],
    "rain-water": ["water", "细雨听檐", "春水微漾"],
    "awakening-of-insects": ["workshop", "一声春雷", "万物初醒"],
    "spring-equinox": ["sunroom", "昼夜平分", "半日春光"],
    "grain-rain": ["water", "雨生百谷", "秧苗入田"],
    "start-of-summer": ["water", "荷尖初立", "绿意满池"],
    "grain-buds": ["woodcut", "麦穗初满", "留半分余"],
    "grain-in-ear": ["woodcut", "芒野播种", "夏麦归仓"],
    "summer-solstice": ["sunroom", "白昼如金", "日影最短"],
    "minor-heat": ["water", "长风穿堂", "暑意初生"],
    "major-heat": ["sunroom", "炎光当空", "坐等晚凉"],
    "start-of-autumn": ["ink", "一叶知秋", "凉意入纸"],
    "end-of-heat": ["water", "残暑随风", "晚来新凉"],
    "white-dew": ["frost", "露白草尖", "清晨有霜"],
    "autumn-equinox": ["woodcut", "秋光平分", "满畦收成"],
    "cold-dew": ["frost", "露冷风清", "深秋短笺"],
    "frost-descent": ["frost", "草木披霜", "灯火渐暖"],
    "start-of-winter": ["evergreen", "草木归藏", "小炉新火"],
    "minor-snow": ["frost", "轻雪初来", "薄白入窗"],
    "major-snow": ["frost", "千枝成雪", "闭户听雪"],
    "winter-solstice": ["lantern", "炉火围坐", "长夜渐短", "冬至"]
  };

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  function dateKey(date) {
    return date.getUTCFullYear() + "-" + pad(date.getUTCMonth() + 1) + "-" + pad(date.getUTCDate());
  }

  // The site uses Beijing time, including on browsers without modern calendar APIs.
  function today(now) {
    return dateKey(new Date((now === undefined ? Date.now() : now) + SHANGHAI_OFFSET));
  }

  function localDateTime(timestamp) {
    var date = new Date(timestamp + SHANGHAI_OFFSET);
    return dateKey(date) + "T" + pad(date.getUTCHours()) + ":" + pad(date.getUTCMinutes());
  }

  function parseLocalDateTime(value) {
    var local = value.trim().replace(" ", "T");
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) || local < "2000-01-01T00:00") return null;
    var time = Date.parse(local + ":00+08:00");
    return isFinite(time) && localDateTime(time) === local ? new Date(time).toISOString() : null;
  }

  function easterSunday(year) {
    // Gregorian computus (Meeus/Jones/Butcher).
    var a = year % 19, b = Math.floor(year / 100), c = year % 100;
    var f = Math.floor((b + 8) / 25);
    var h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - f + 1) / 3) + 15) % 30;
    var l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
    var m = Math.floor((a + 11 * h + 22 * l) / 451);
    var n = h + l - 7 * m + 114;
    return dateKey(new Date(Date.UTC(year, Math.floor(n / 31) - 1, n % 31 + 1)));
  }

  function builtIns(day) {
    var parts = day.split("-");
    var year = Number(parts[0]), month = Number(parts[1]), date = Number(parts[2]);
    var result = [];
    var packed = window.hsHolidayDates;
    var annual = packed && packed.days[year - packed.firstYear];
    var terms = packed && packed.terms && packed.terms[year - packed.firstYear];
    var dashDay = parts[1] + "-" + parts[2];
    var mmdd = parts[1] + parts[2];
    // Entries are appended in priority order; exams take precedence in resolveEvents().
    if (annual) {
      lunar.forEach(function (item, index) {
        if (annual.slice(index * 4, index * 4 + 4) === mmdd) result.push(item);
      });
    }
    if (chineseDates[dashDay]) result.push(chineseDates[dashDay]);
    if (internationalDates[dashDay]) result.push(internationalDates[dashDay]);

    var weekday = new Date(Date.UTC(year, month - 1, date)).getUTCDay();
    if ((month === 3 || month === 4) && day === easterSunday(year)) result.push(easter);
    if (month === 5 && weekday === 0 && date >= 8 && date <= 14) result.push(mothers);
    if (month === 6 && weekday === 0 && date >= 15 && date <= 21) result.push(fathers);
    if (month === 11 && weekday === 4 && date >= 22 && date <= 28) result.push(thanksgiving);
    if (month === 9 && day === dateKey(new Date(Date.UTC(year, 0, 256)))) result.push(programmers);
    if (dashDay === "10-24") result.push(programmers1024);
    if (terms) {
      solarTerms.forEach(function (item, index) {
        if (item.id !== "qingming" && terms.slice(index * 4, index * 4 + 4) === mmdd) result.push(item);
      });
    }
    return result;
  }

  function fetchJson(path, method, token, body) {
    var config = window.HOMEWORK_SHOWER_CONFIG;
    var headers = { apikey: config.supabaseKey, Accept: "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    if (method !== "GET") headers.Prefer = "return=representation";
    if (body) headers["Content-Type"] = "application/json";
    return window.fetch(config.supabaseUrl + "/rest/v1/" + path, {
      method: method,
      headers: headers,
      body: body ? JSON.stringify(body) : undefined
    }).then(function (response) {
      if (!response.ok) {
        var error = new Error("HTTP " + response.status);
        error.status = response.status;
        throw error;
      }
      return response.json();
    });
  }

  function request(query, method, token, body) {
    return fetchJson("exam_holidays?select=" + FIELDS + query, method, token, body);
  }

  function resolveEvents(timestamp, rows, preference, day) {
    var dayStart = day ? Date.parse(day + "T00:00:00+08:00") : NaN;
    var exams = rows.filter(function (row) {
      var start = Date.parse(row.starts_at), end = Date.parse(row.ends_at);
      return day
        ? start < dayStart + DAY_MS && dayStart < end
        : start <= timestamp && timestamp < end;
    }).map(function (row) {
      var item = event(exam.id, row.name, row.greeting, exam.seed, exam.ink, exam.night, exam.icon);
      item.startsAt = row.starts_at;
      item.endsAt = row.ends_at;
      return item;
    });
    if (exams.length) return exams;
    if (preference === "default") return [];
    return byId[preference] ? [byId[preference]] : builtIns(day || today(timestamp));
  }

  var preference = "auto";
  var boardDate = "";

  function setBoardDate(day) {
    if (boardDate === day) return;
    boardDate = day;
    window.dispatchEvent(new Event("hs-holiday-date-change"));
  }

  function readPreference() {
    try {
      var value = window.localStorage.getItem(PREFERENCE_KEY);
      preference = value === "default" || byId[value] ? value : "auto";
    } catch (error) {}
  }
  readPreference();

  var forced = false;
  function bindPreference(select) {
    if (!select) return;
    var optionTag = select.tagName === "M3E-SELECT" ? "m3e-option" : "option";
    select.textContent = "";
    [{ id: "auto", name: "自动" }, { id: "default", name: "默认" }].concat(options).forEach(function (item) {
      var option = document.createElement(optionTag);
      option.setAttribute("value", item.id);
      option.textContent = item.name;
      select.appendChild(option);
    });
    select.value = preference;
    syncPreferenceControls();
    select.addEventListener("change", function () {
      var value = select.value;
      if (value !== "auto" && value !== "default" && !byId[value]) return;
      preference = value;
      try { window.localStorage.setItem(PREFERENCE_KEY, preference); } catch (error) {}
      window.dispatchEvent(new Event("hs-holiday-theme-change"));
    });
  }

  function syncPreferenceControls() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-holiday-preference]"), function (select) {
      if (select.value !== preference) select.value = preference;
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-holiday-forced]"), function (notice) {
      notice.hidden = !forced;
    });
  }

  function graphic(item) {
    var svg = document.createElementNS(SVG_NS, "svg");
    var path = document.createElementNS(SVG_NS, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    path.setAttribute("d", icons[item.icon]);
    svg.appendChild(path);
    return svg;
  }

  function horizontalPosition(index, count) {
    // Vary spacing continuously, with the widest gaps around the middle.
    var centered = 2 * (index + .5) / count - 1;
    return 50 + 46 * centered * (1.65 - .65 * Math.abs(centered));
  }

  function placeParticle(particle, x) {
    particle.style.setProperty("--particle-x", x.toFixed(2) + "%");
    // On wide, dark holiday stages the edge particles pick up the ornament color.
    particle.style.setProperty("--particle-ink-weight", (100 - 1.82 * Math.abs(x - 50)).toFixed(0) + "%");
  }

  function sideArt(lead, design, side) {
    var rail = document.createElement("div");
    var label = document.createElement("span");
    var caption = document.createElement("span");
    rail.className = "holiday-rail holiday-rail--" + (side === 1 ? "start" : "end");
    label.className = "holiday-rail__label";
    caption.className = "holiday-rail__caption";
    label.textContent = design[3] || lead.name || "考试";
    caption.textContent = design[side];
    rail.appendChild(graphic(lead));
    rail.appendChild(label);
    rail.appendChild(caption);
    return rail;
  }

  var codeLog;
  function appendCodeLog(index, glyph) {
    var line = document.createElement("li");
    var column = document.createElement("span");
    var signal = document.createElement("code");
    column.textContent = "COL " + (index < 9 ? "0" : "") + (index + 1);
    signal.textContent = "\u2191 " + glyph;
    line.appendChild(column);
    line.appendChild(signal);
    codeLog.insertBefore(line, codeLog.firstChild);
    if (codeLog.children.length > 40) codeLog.removeChild(codeLog.lastChild);
  }

  function renderCode(layer, glyphs) {
    var canvas = document.createElement("canvas");
    canvas.className = "holiday-code";
    var context = canvas.getContext("2d");
    if (!context || !window.requestAnimationFrame) return;
    layer.appendChild(canvas);
    var reduced = window.matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");
    var listen = reduced.addEventListener ? "addEventListener" : "addListener";
    var unlisten = reduced.removeEventListener ? "removeEventListener" : "removeListener";
    var columns, rowCount, rowPitch, width, height;
    var frame = 0, last = -Infinity;

    function draw(now) {
      frame = window.requestAnimationFrame(draw);
      if (now - last < 1000 / 30 - 2) return;
      last = now;
      context.clearRect(0, 0, width, height);
      for (var index = 0; index < columns.length; index++) {
        var column = columns[index];
        for (var row = 0; row < rowCount; row++) {
          // Only the phase advances. Each cell lights at once after the one below it.
          var phase = now + column.offset - (rowCount - 1 - row) * column.step;
          var sweep = Math.floor(phase / column.period);
          var age = phase - sweep * column.period;
          if (age >= column.tail) continue;
          var glyph = (index * 13 + row * 5 + sweep * 7) % glyphs.length;
          var character = glyphs.charAt((glyph + glyphs.length) % glyphs.length);
          context.globalAlpha = column.peak * Math.pow(1 - age / column.tail, 1.35);
          context.fillText(character, column.x, (row + .5) * rowPitch);
          if (row === rowCount - 1 && column.sweep !== sweep) {
            column.sweep = sweep;
            if (codeLog) appendCodeLog(index, character);
          }
        }
      }
    }

    function resize() {
      width = layer.clientWidth;
      height = layer.clientHeight;
      if (!width || !height) return;
      var scale = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(4500000 / (width * height)));
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.font = "700 " + (width < 500 ? 13 : 15) + "px ui-monospace, Consolas, monospace";
      context.fillStyle = window.getComputedStyle(canvas).color;
      rowCount = Math.max(1, Math.ceil(height / 33));
      rowPitch = height / rowCount;
      var count = Math.max(1, Math.ceil(width / (width < 500 ? 34 : 42)));
      var now = window.performance.now();
      columns = [];
      for (var i = 0; i < count; i++) {
        var unit = 2 * (i + .5) / count - 1;
        var edge = Math.abs(unit);
        var step = 52 + (i * 11 % 29);
        // Half the fade time and twice the cycle yield a quarter of the active cells.
        var sweep = Math.max(10, rowCount) * step;
        var period = 2 * sweep;
        var offset = (i * 421 % 997) / 997 * period;
        columns.push({
          x: width / 2 + (width / 2 - 2) * unit * (1.48 - .48 * edge),
          peak: .5 + .44 * edge * edge,
          step: step,
          period: period,
          tail: .5 * Math.min(sweep * .72, 620 + (i * 137 % 190)),
          offset: offset,
          sweep: Math.floor((now + offset) / period)
        });
      }
    }

    function update() {
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      if (document.hidden || reduced.matches) return;
      resize();
      if (columns) frame = window.requestAnimationFrame(draw);
    }

    var usesEvent = listen === "addEventListener";
    if (usesEvent) reduced[listen]("change", update);
    else reduced[listen](update);
    window.addEventListener("resize", update);
    document.addEventListener("visibilitychange", update);
    update();
    return function () {
      if (frame) window.cancelAnimationFrame(frame);
      if (usesEvent) reduced[unlisten]("change", update);
      else reduced[unlisten](update);
      window.removeEventListener("resize", update);
      document.removeEventListener("visibilitychange", update);
    };
  }

  function renderDriftingParticles(layer, lead, motion) {
    var count = motion === "snow" ? 42 : lead.id === "exam" ? 16 : 32;
    for (var i = 0; i < count; i++) {
      var particle = graphic(lead);
      var position = (i * 5) % count;
      var duration = (motion === "rain" ? 11 : lead.id === "exam" ? 23 : 16) + (i * 3) % 9;
      particle.setAttribute("class", "holiday-particle");
      placeParticle(particle, horizontalPosition(position, count));
      particle.style.setProperty("--particle-drift", (position < count / 2 ? 1 : -1) * (7 + i * 7 % 13) + "px");
      particle.style.setProperty("--particle-size", (18 + (i * 5) % 17) + "px");
      particle.style.setProperty("--particle-delay", -((i * 2.17 + .9) % duration) + "s");
      particle.style.setProperty("--particle-duration", duration + "s");
      layer.appendChild(particle);
    }
  }

  var removeCode;
  function renderAtmosphere(lead) {
    var layer = document.getElementById("holiday-atmosphere");
    if (layer && (!lead || layer.getAttribute("data-skin") !== lead.id)) {
      if (removeCode) removeCode();
      removeCode = null;
      layer.parentNode.removeChild(layer);
      layer = null;
    }
    if (layer || !lead) return;
    layer = document.createElement("div");
    layer.id = "holiday-atmosphere";
    layer.className = "holiday-atmosphere";
    layer.setAttribute("data-skin", lead.id);
    layer.setAttribute("aria-hidden", "true");
    layer.setAttribute("inert", "");
    var isCode = lead.id === "programmers" || lead.id === "programmers-1024";
    var motion = lead.motion || (isCode ? "code" : lead.id === "qingming" ? "rain" : "drift");
    var design = decor[lead.id];
    layer.setAttribute("data-motion", motion);
    layer.appendChild(sideArt(lead, design, 1));
    layer.appendChild(sideArt(lead, design, 2));
    document.body.appendChild(layer);
    if (isCode) removeCode = renderCode(layer, lead.id === "programmers-1024" ? "01{}();+=<>_/[]" : "01");
    else renderDriftingParticles(layer, lead, motion);
  }

  function renderBanner(banner, events) {
    if (!banner) return;
    var items = document.createDocumentFragment();
    events.forEach(function (item) {
      var row = document.createElement("div");
      var copy = document.createElement("div");
      var title = document.createElement("strong");
      var greeting = document.createElement("p");
      row.className = "holiday-banner__row";
      row.style.setProperty("--holiday-ink", item.ink);
      row.style.setProperty("--holiday-night", item.night);
      title.textContent = item.name;
      greeting.textContent = item.greeting;
      copy.appendChild(title);
      copy.appendChild(greeting);
      row.appendChild(graphic(item));
      row.appendChild(copy);
      items.appendChild(row);
    });
    banner.textContent = "";
    banner.appendChild(items);
    banner.hidden = !events.length;
  }

  var pages = Object.create(null);
  var mountedPage, pageGeneration = 0;

  function getPage(id) {
    if (!pages[id]) {
      pages[id] = window.fetch(pageSource[1] + "themes/" + id + ".html" + (pageSource[2] || ""))
        .then(function (response) {
          if (!response.ok) throw new Error("Theme page unavailable");
          return response.text();
        }).then(function (source) {
          var parsed = new DOMParser().parseFromString(source, "text/html");
          var template = parsed.querySelector('template[data-holiday-page="' + id + '"]');
          if (!template || !template.content) throw new Error("Theme page has no template");
          return template.content;
        }).catch(function (error) {
          delete pages[id];
          throw error;
        });
    }
    return pages[id];
  }

  function connectPageControls(stage, page) {
    var reset = [];
    Array.prototype.forEach.call(page.querySelectorAll("[data-holiday-toggle]"), function (button) {
      var key = "data-festival-" + button.getAttribute("data-holiday-toggle");
      button.addEventListener("click", function () {
        var on = button.getAttribute("aria-pressed") !== "true";
        button.setAttribute("aria-pressed", String(on));
        if (on) stage.setAttribute(key, button.getAttribute("data-holiday-on") || "true");
        else stage.removeAttribute(key);
      });
      reset.push(function () { stage.removeAttribute(key); });
    });
    Array.prototype.forEach.call(page.querySelectorAll("input[data-holiday-range]"), function (input) {
      var key = "--festival-" + input.getAttribute("data-holiday-range");
      function update() { stage.style.setProperty(key, input.value); }
      input.addEventListener("input", update);
      input.addEventListener("change", update);
      update();
      reset.push(function () { stage.style.removeProperty(key); });
    });
    var log = page.querySelector("[data-holiday-code-log]");
    if (log) {
      codeLog = log;
      reset.push(function () { codeLog = null; });
    }
    return function () { reset.forEach(function (clear) { clear(); }); };
  }

  function installPage(template, banner, events) {
    var id = events[0].id;
    var fragment = document.importNode(template, true);
    var css = fragment.querySelector("style");
    var stage = document.getElementById("holiday-stage");
    var reset, nodes = [], update = function () {};
    if (css) {
      css.setAttribute("data-holiday-style", "1");
      document.head.appendChild(css);
    }

    if (stage && banner) {
      var title = fragment.querySelectorAll("[data-holiday-title]");
      var greeting = fragment.querySelectorAll("[data-holiday-greeting]");
      var schedule = fragment.querySelector("[data-holiday-schedule]");
      var primary = fragment.querySelector('[data-holiday-area="lead"]');
      var more = document.createElement("details");
      var label = document.createElement("summary");
      var list = document.createElement("ul");
      more.className = "festival-coincidences";
      label.textContent = "\u540c\u65e5\u8282\u65e5";
      more.appendChild(label);
      more.appendChild(list);
      if (primary) primary.appendChild(more);
      Array.prototype.forEach.call(fragment.querySelectorAll("[data-holiday-icon]"), function (spot) {
        spot.appendChild(graphic(events[0]));
      });

      update = function (items) {
        var lead = items[0];
        Array.prototype.forEach.call(title, function (node) { node.textContent = lead.name; });
        Array.prototype.forEach.call(greeting, function (node) { node.textContent = lead.greeting; });
        if (schedule && lead.startsAt && lead.endsAt) {
          var start = localDateTime(Date.parse(lead.startsAt)).replace("T", " ");
          var end = localDateTime(Date.parse(lead.endsAt)).replace("T", " ");
          schedule.textContent = start + " / " + end;
        }
        more.hidden = items.length < 2;
        list.textContent = "";
        items.slice(1).forEach(function (item) {
          var li = document.createElement("li");
          li.textContent = item.name + "\uff1a" + item.greeting;
          list.appendChild(li);
        });
      };
      reset = connectPageControls(stage, fragment);
      update(events);
      nodes = Array.prototype.slice.call(fragment.querySelectorAll("[data-holiday-area]"));
      nodes.forEach(function (node) {
        if (node.getAttribute("data-holiday-area") === "foot") stage.appendChild(node);
        else stage.insertBefore(node, banner);
      });
    }

    document.documentElement.setAttribute("data-holiday-page", id);
    renderBanner(banner, []);
    return {
      id: id,
      update: update,
      remove: function () {
        document.documentElement.removeAttribute("data-holiday-page");
        if (reset) reset();
        if (css && css.parentNode) css.parentNode.removeChild(css);
        nodes.forEach(function (node) { if (node.parentNode) node.parentNode.removeChild(node); });
      }
    };
  }

  function renderPage(banner, events) {
    var id = events[0] && events[0].id;
    if (mountedPage && mountedPage.id === id) {
      mountedPage.update(events);
      return;
    }
    if (mountedPage) mountedPage.remove();
    mountedPage = null;
    renderBanner(banner, events);
    var lookup = ++pageGeneration;
    if (!id || !pageSource || !window.fetch || !window.DOMParser) return;
    return getPage(id).then(function (template) {
      if (lookup === pageGeneration) mountedPage = installPage(template, banner, events);
    }).catch(function () { /* Keep the built-in fallback if a theme file isn't available. */ });
  }

  function render(banner, events) {
    var theme = document.querySelector("body > m3e-theme");
    var base = theme && (theme.getAttribute("data-base-color") || theme.getAttribute("color"));
    if (theme && !theme.hasAttribute("data-base-color")) theme.setAttribute("data-base-color", base);

    var root = document.documentElement;
    var style = root.style;
    var lead = events[0];
    if (lead && lead.season) root.setAttribute("data-holiday-season", lead.season);
    else root.removeAttribute("data-holiday-season");
    forced = Boolean(lead && lead.id === exam.id);
    syncPreferenceControls();

    if (theme && theme.getAttribute("color") !== (lead ? lead.seed : base)) {
      theme.setAttribute("color", lead ? lead.seed : base);
    }
    if (lead) {
      root.setAttribute("data-holiday-theme", lead.id);
      root.setAttribute("data-holiday-layout", decor[lead.id][0]);
      style.setProperty("--holiday-ink", lead.ink);
      style.setProperty("--holiday-night", lead.night);
    } else {
      root.removeAttribute("data-holiday-theme");
      root.removeAttribute("data-holiday-layout");
      style.removeProperty("--holiday-ink");
      style.removeProperty("--holiday-night");
    }
    renderAtmosphere(lead);
    var pageReady = renderPage(banner, events);
    if (!lead || !pageSource || !window.hsBoot || !window.hsBoot.active) return pageReady;
    var texture = new Image();
    var textureReady = new Promise(function (resolve) {
      texture.onload = texture.onerror = resolve;
      texture.src = pageSource[1] + "assets/holiday-patterns.svg#" + lead.id;
    }).then(function () {
      if (texture.decode) return texture.decode().catch(function () {});
    });
    return Promise.all([pageReady, textureReady]);
  }

  var initialTheme;
  var syncPageFn = null;

  function mount() {
    if (initialTheme) return initialTheme;
    var banner = document.getElementById("holiday-banner");
    bindPreference(document.getElementById("holiday-theme-select"));
    var rows = [], timer, generation = 0, nextStart = 0, paintKey, paintReady;
    var firstPaintPending = Boolean(window.hsBoot && window.hsBoot.active);

    function paint() {
      var now = Date.now();
      var events = resolveEvents(now, rows, preference, boardDate);
      var key = JSON.stringify([preference, events]);
      if (key !== paintKey) {
        paintReady = render(banner, events);
        paintKey = key;
      }

      var boundary = now + DAY_MS - (now + SHANGHAI_OFFSET) % DAY_MS;
      rows.forEach(function (row) {
        var end = Date.parse(row.ends_at);
        if (end > now) boundary = Math.min(boundary, end);
      });
      if (nextStart > now) boundary = Math.min(boundary, nextStart);
      window.clearTimeout(timer);
      timer = window.setTimeout(function () {
        paint();
        if (nextStart && nextStart <= Date.now()) refresh();
      }, boundary - now + 10);
      return paintReady;
    }

    function refresh(initial) {
      if (initial !== true) {
        // Foreground and online events must not supersede the startup lookup.
        if (firstPaintPending) return initialTheme;
        paint();
      }
      if (!window.fetch || !window.HOMEWORK_SHOWER_CONFIG) return Promise.resolve(paint());
      var lookup = ++generation;
      // Built-ins still work if the network or the optional exam migration is unavailable.
      var request = fetchJson("rpc/current_exam_holidays", "GET");
      if (initial === true && window.hsBoot) request = window.hsBoot.limit(request, 6500);
      return request
        .then(function (data) {
          if (lookup !== generation) return paintReady;
          rows = Array.isArray(data.active) ? data.active : [];
          nextStart = data.next_start ? Date.parse(data.next_start) : 0;
          return paint();
        }, function () { return paint(); });
    }

    syncPageFn = function () {
      // 时光机选中的日期只属于时光机当前页面；同文档切回首页或其他页面时清掉，
      // 否则节日主题会继续停在之前选中的历史日期。
      boardDate = "";
      if (mountedPage) {
        mountedPage.remove();
        mountedPage = null;
        ++pageGeneration;
      }
      banner = document.getElementById("holiday-banner");
      bindPreference(document.getElementById("holiday-theme-select"));
      paintKey = "";
      return paint();
    };

    document.addEventListener("visibilitychange", function () { if (!document.hidden) refresh(); });
    window.addEventListener("pageshow", function (e) { if (e.persisted) refresh(); });
    window.addEventListener("online", refresh);
    window.addEventListener("hs-holiday-theme-change", paint);
    window.addEventListener("hs-holiday-date-change", paint);
    window.addEventListener("storage", function (e) {
      if (e.key === PREFERENCE_KEY || e.key === null) { readPreference(); paint(); }
    });
    window.setInterval(function () { if (!document.hidden) refresh(); }, 60000);
    initialTheme = refresh(true);
    if (firstPaintPending) initialTheme = initialTheme.then(function waitForCurrentPaint() {
      var ready = paintReady;
      return Promise.resolve(ready).then(function () {
        if (ready !== paintReady) return waitForCurrentPaint();
        firstPaintPending = false;
      });
    });
    return initialTheme;
  }

  window.hsHolidays = {
    mount: mount, bindPreference: bindPreference, setBoardDate: setBoardDate, today: today, builtIns: builtIns,
    resolveEvents: resolveEvents, localDateTime: localDateTime, parseLocalDateTime: parseLocalDateTime,
    request: request,
    syncPage: function () { return syncPageFn ? syncPageFn() : mount(); }
  };

  if (typeof document !== "undefined" && !window.hsBoot) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
    else mount();
  }
})();
