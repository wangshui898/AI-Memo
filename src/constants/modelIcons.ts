import alibabacloud from '@/assets/model-icons/alibabacloud-color.svg';
import baai from '@/assets/model-icons/baai.svg';
import baichuan from '@/assets/model-icons/baichuan-color.svg';
import baidu from '@/assets/model-icons/baidu-color.svg';
import chatglm from '@/assets/model-icons/chatglm-color.svg';
import codegeex from '@/assets/model-icons/codegeex-color.svg';
import cogvideo from '@/assets/model-icons/cogvideo-color.svg';
import cogview from '@/assets/model-icons/cogview-color.svg';
import deepseek from '@/assets/model-icons/deepseek-color.svg';
import doubao from '@/assets/model-icons/doubao-color.svg';
import glmv from '@/assets/model-icons/glmv-color.svg';
import hunyuan from '@/assets/model-icons/hunyuan-color.svg';
import kimi from '@/assets/model-icons/kimi-color.svg';
import kling from '@/assets/model-icons/kling-color.svg';
import longcat from '@/assets/model-icons/longcat-color.svg';
import minimax from '@/assets/model-icons/minimax-color.svg';
import moonshot from '@/assets/model-icons/moonshot.svg';
import qwen from '@/assets/model-icons/qwen-color.svg';
import qingyan from '@/assets/model-icons/qingyan-color.svg';
import sensenova from '@/assets/model-icons/sensenova-color.svg';
import stepfun from '@/assets/model-icons/stepfun-color.svg';
import tiangong from '@/assets/model-icons/tiangong-color.svg';
import volcengine from '@/assets/model-icons/volcengine-color.svg';
import yi from '@/assets/model-icons/yi-color.svg';
import yuanbao from '@/assets/model-icons/yuanbao-color.svg';
import zai from '@/assets/model-icons/zai.svg';
import zhipu from '@/assets/model-icons/zhipu-color.svg';

// 图标来源：@lobehub/icons-static-svg（经用户提供的 npmmirror 静态地址下载）。
export const MODEL_ICON_OPTIONS = [
  { id: 'deepseek', label: 'DeepSeek', url: deepseek },
  { id: 'qwen', label: '通义千问', url: qwen },
  { id: 'doubao', label: '豆包', url: doubao },
  { id: 'kimi', label: 'Kimi', url: kimi },
  { id: 'moonshot', label: '月之暗面', url: moonshot },
  { id: 'zhipu', label: '智谱', url: zhipu },
  { id: 'chatglm', label: 'ChatGLM', url: chatglm },
  { id: 'qingyan', label: '智谱清言', url: qingyan },
  { id: 'baidu', label: '百度', url: baidu },
  { id: 'hunyuan', label: '腾讯混元', url: hunyuan },
  { id: 'yuanbao', label: '腾讯元宝', url: yuanbao },
  { id: 'minimax', label: 'MiniMax', url: minimax },
  { id: 'baichuan', label: '百川', url: baichuan },
  { id: 'yi', label: '零一万物 Yi', url: yi },
  { id: 'baai', label: '智源 BAAI', url: baai },
  { id: 'tiangong', label: '天工', url: tiangong },
  { id: 'alibabacloud', label: '阿里云百炼', url: alibabacloud },
  { id: 'volcengine', label: '火山引擎', url: volcengine },
  { id: 'sensenova', label: '商汤 SenseNova', url: sensenova },
  { id: 'stepfun', label: '阶跃星辰', url: stepfun },
  { id: 'kling', label: '快手可灵', url: kling },
  { id: 'longcat', label: 'LongCat', url: longcat },
  { id: 'codegeex', label: 'CodeGeeX', url: codegeex },
  { id: 'cogview', label: 'CogView', url: cogview },
  { id: 'cogvideo', label: 'CogVideo', url: cogvideo },
  { id: 'glmv', label: 'GLM-V', url: glmv },
  { id: 'zai', label: 'Z.ai', url: zai },
] as const;

export type ModelIconId = (typeof MODEL_ICON_OPTIONS)[number]['id'];

const MODEL_ICON_URLS = new Map<string, string>(MODEL_ICON_OPTIONS.map((item) => [item.id, item.url]));

export function modelIconUrl(id?: string | null): string | undefined {
  return id ? MODEL_ICON_URLS.get(id) : undefined;
}
