import test from 'node:test';
import assert from 'node:assert/strict';
import { messageReaction, reactionsByMessage, toggleUserReaction, userReactionNote } from '../src/lib/messageReaction.js';

const first = {id:'a',from:'user',text:'今天看到一颗星星'};
const last = {id:'b',from:'user',text:'真的好亮'};
const recent = [first,last,{from:'ai',text:'星星'},{from:'user',groupLines:true,text:'群聊摘录'}];

test('默认回应最新消息，原话片段只定位最近的本人消息',()=>{
  assert.deepEqual(messageReaction('🥹', recent),{target:'b',emoji:'🥹'});
  assert.deepEqual(messageReaction(' 💛 ｜ 星星 ', recent),{target:'a',emoji:'💛'});
  assert.equal(messageReaction('💛|群聊', recent),null);
  assert.equal(messageReaction('💛|不存在', recent),null);
  assert.equal(messageReaction('💛', [...recent,{id:'c',from:'user',poke:'user'}]),null);
});
test('一次只能贴一个 emoji，支持肤色、旗帜和组合表情',()=>{
  for (const s of ['❤️','🫶🏽','👩🏻‍💻','🇨🇳','1️⃣','❤️‍🔥']) assert.equal(messageReaction(s,recent)?.emoji,s);
  for (const s of ['🥰🥰','yes','1','👍 |','💛|星星|真的','🙂文字']) assert.equal(messageReaction(s,recent),null);
});
test('回应跟随当前分支，群聊每个小机只保留最近的一个',()=>{
  const reply=(emoji,who='main')=>({from:'ai',who,reaction:messageReaction(emoji,recent)});
  const path=[...recent,reply('🐙'),reply('🦀','cc'),reply('😌'),{...reply('😆'),pending:true},{...reply('🙃'),error:true}];
  assert.deepEqual([...reactionsByMessage(path).get('b').values()].map(m=>m.reaction.emoji),['😌','🦀']);
  assert.equal(reactionsByMessage(recent).size,0);
});

test('用户可以分别回应不同气泡，换表情并再次点选取消', () => {
  const m = { from:"ai", text:"第一句\n\n第二句" };
  toggleUserReaction(m, 1, "🐙");
  toggleUserReaction(m, 0, "😂");
  toggleUserReaction(m, 1, "🥰");
  assert.deepEqual(m.userReactions, {0:"😂",1:"🥰"});
  toggleUserReaction(m, 0, "😂");
  assert.equal(userReactionNote(m, m.text.split("\n\n")), "【对方贴在上条回复下的表情】「第二句」🥰");
  toggleUserReaction(m, 1, "🥰");
  assert.equal(m.userReactions, undefined);
  assert.equal(m.text, "第一句\n\n第二句");
});
test('不给自己的消息、生成中和错误消息贴表情', () => {
  for (const m of [{from:"user"}, {from:"ai",pending:true}, {from:"ai",error:true}]) {
    toggleUserReaction(m, 0, "🥰");
    assert.equal(m.userReactions, undefined);
  }
});
