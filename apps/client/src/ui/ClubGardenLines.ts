import type {StoryLine} from './StoryDialogue';

/**
 * What the student minding a stall says about its empty vase: why this table wants a flower (two lines), the thanks
 * when one is given, and the return visit while it is on show. One voice per listed club, written around its
 * interest only: these are fictional students on duty, not statements of what the real clubs organise.
 */
type Talk={invite:string;purpose:string;thanks:string;back:string};
const stories:Record<string,Talk>={
  korean:{invite:'「花」用韩语念出来只有一个音，像轻轻合了一下嘴。',purpose:'桌上的单词卡写了一摞，就缺一枝真的来对照。',thanks:'放好了。今天第一张单词卡，就写它。',back:'你那枝还在。我把它那张单词卡立在花瓶旁边了。'},
  reader:{invite:'还书的人总把书往这张桌上一放就走。',purpose:'我想摆个花瓶，让人多停半分钟，顺手翻翻别人刚还的那本。',thanks:'放在还书那一摞旁边了。有书签挡着，倒不了。',back:'你的花还在还书那一摞旁边，没被书压着。'},
  electronics:{invite:'桌上全是板子和线，路过的人看一眼就走。',purpose:'放枝花吧。至少让人知道，焊板子的人也分得清花和电容。',thanks:'收到。我把它放在离电烙铁最远的那个角。',back:'花好好的，离烙铁很远。放心。'},
  aigc:{invite:'我们让模型画了一上午的花，每一张都挑不出毛病。',purpose:'挑不出毛病就是毛病。想放一枝真的在旁边，有虫眼的更好。',thanks:'就是这种。花瓣边上缺一小块，机器不会这么画。',back:'你那枝还摆着。旁边那些画都被它比下去了。'},
  aerobics:{invite:'我们的桌子最空，垫子和音响都在地上。',purpose:'练的时候眼睛得有个地方盯着。花瓶摆正了，正好当前方。',thanks:'摆正了。待会儿转体，大家就看着它找方向。',back:'你的花还立在正前方，没人舍得挪它。'},
  denim:{invite:'这个花瓶套是旧牛仔裤的裤腿改的，针脚有点歪。',purpose:'套子做好了，里头一直空着。布是旧的，想配一枝新的。',thanks:'蓝布配它正好。针脚歪的那边，我转到后面去了。',back:'你那枝还插在裤腿花瓶里。歪针脚我没拆，就那样吧。'},
  maker:{invite:'这个花瓶底座是我们自己打印的。第三版，前两版都漏水。',purpose:'想找一枝花试试，它到底站不站得稳。',thanks:'站稳了，没漏。第三版可以定稿了。',back:'底座到现在没漏。你的花替我们做完了测试。'},
  energy:{invite:'这个花瓶是饮料瓶裁的，瓶盖我们也留着用。',purpose:'买来的花要坐很远的车。实践园的走几步就到，所以想要园里种的。',thanks:'谢谢。它是今天这张桌上跑得最近的一样东西。',back:'你的花还在瓶子里。水我每次只添半杯，够它喝。'},
  photo:{invite:'我想拍一组摊位的静物。桌上只有传单，拍出来像证件照。',purpose:'缺一个有高有低的东西。花最好，不用摆，自己就有姿态。',thanks:'放这儿，侧光正好打到。这下像张照片了。',back:'你的花还在老位置。光线转过去以后，它比上午上镜。'},
  dubbing:{invite:'我们练配音，对着稿子念久了，嗓子是紧的。',purpose:'有个老办法：对着一样真东西说话，声音会松下来。想借枝花当对象。',thanks:'好，今天这段台词就对着它念。',back:'花还在。对着它念，比对着墙顺。'},
  craft:{invite:'这个花瓶是拿报纸一层层糊出来的，晾了三天。',purpose:'糊完才发现，手边没有一枝配得上它的花。',thanks:'配上了。纸糊的怕水，我在里面垫了个小玻璃管。',back:'你的花还在纸花瓶里。玻璃管没漏，放心。'},
  robot:{invite:'机械臂今天的练习，是夹起一枝花放进瓶里。',purpose:'假花它夹得很稳，我们想换真的。真花的茎会滑。',thanks:'……放进去了，没折。我们在旁边屏着气看完的。',back:'你那枝还在瓶里。机械臂后来没敢再碰它。'},
  heritage:{invite:'桌上摆的剪纸和拓片，都是照着花草做出来的。',purpose:'照着做的东西摆了一桌，倒缺一枝本来的样子给人对一对。',thanks:'摆在剪纸旁边了。哪一刀照的是哪片叶子，这下看得出。',back:'你的花还在剪纸旁边。两样摆一起，像原稿和抄本。'},
  vi:{invite:'我们摊上有个小传感器，能读土里的湿度。',purpose:'它一直插在空杯子里，读数是一条直线。想要一枝真的，让它有点事做。',thanks:'读数动了。它在喝水，喝得比我想的快。',back:'你的花还连着传感器。曲线很平稳，它过得不错。'},
  baking:{invite:'试吃盘旁边空了一块，摆什么都像少点东西。',purpose:'别太香的就好。抢了黄油味，人就不知道该闻哪个了。',thanks:'这枝正好，味道淡。放盘子左边，不挡人伸手。',back:'你的花还在盘子左边，没抢黄油的味道。'},
  mind:{invite:'这张桌子不发传单，就放了两把椅子。',purpose:'有人坐下来不想说话，眼睛总得有个地方放。花比手机好。',thanks:'放好了。谁坐下来，第一眼就能看到它。',back:'你的花还在两把椅子中间。想坐就坐，不用说话。'},
  dancesport:{invite:'我们借了张小圆桌，想摆成舞会边上的样子。',purpose:'就差一枝花。跳的人不看它，可是没有它，就不像舞会。',thanks:'好了。圆桌、花，再放首曲子，就齐了。',back:'你那枝还在小圆桌上。转过来的时候，余光里能看到它。'},
  faith:{invite:'摊上摆的都是书和读书笔记，有同学说太素了。',purpose:'我们商量了一下，觉得他说得对。添一枝花，不耽误读书。',thanks:'摆在笔记本旁边了。素还是素，不过好多了。',back:'你的花还在笔记本旁边。书照读，花照开，两不耽误。'},
  logic:{invite:'数过花瓣吗？很多花的瓣数落在同一串数上：3、5、8、13。',purpose:'我们想放一枝真的，让路过的人自己数。数出例外也算赢。',thanks:'我先数一遍……你也数数，看跟我一不一样。',back:'你那枝还在。瓣数我没写出来，留给路过的人自己数。'},
  recite:{invite:'我们练朗诵，稿子里十首有八首写到花。',purpose:'念的人多半没认真看过一枝。放在这儿，念之前先看一眼。',thanks:'好。下一首念到「花」字，我知道该停多久了。',back:'你的花还在稿子旁边。念到那一句，我会抬头看它。'},
  referee:{invite:'裁判桌上该有的都有：哨子、记分牌、秒表。',purpose:'就是太像要开赛了，没人敢过来问。放枝花，算个暂停手势。',thanks:'好，比赛暂停。想问规则的，现在可以过来了。',back:'你的花还在记分牌旁边。本场没有判罚，它表现良好。'},
  literature:{invite:'我们在攒句子，每人写一句自己今天看见的东西。',purpose:'写来写去都是食堂和操场。想放一枝花，看谁先写到它。',thanks:'放下了。我不提醒，看第一个写它的人怎么写。',back:'你的花还在本子旁边，今天还没蔫。'},
  festival:{invite:'按老讲究，什么时节，案头就摆什么花。',purpose:'我们查了一圈该摆哪样，最后觉得：园里现在开着的，就是当令的。',thanks:'当令的来了。摆在案头正中，不偏不倚。',back:'你那枝还在案头。放了一阵不算新鲜了，可还是当令的。'},
  space:{invite:'空间站里种过菜，也开过花。我们一直在讲这件事。',purpose:'讲了半天，手边连一枝地上的花都没有，不太像话。',thanks:'有了。地面对照组，就它了。',back:'地面对照组状态良好。你的花还在。'},
  chess:{invite:'棋盘旁边一般放茶，我们想放枝花。',purpose:'长考的时候盯着棋盘，越看越乱。抬头看看别的，回来反而清楚。',thanks:'摆在棋钟旁边了。下一步想不出来，就看它。',back:'你的花还在棋钟旁边。谁长考，谁就盯着它。'},
  english:{invite:'我们在做单词卡，一张卡配一样实物。',purpose:'「flower」那张一直空着。画的不算，得是真的。',thanks:'这张卡齐了。petal、stem、leaf，都指给人看得见。',back:'你的花还配着那张卡。有它在，这几个词不用背。'},
  debate:{invite:'我们刚吵完一轮：招新桌上该不该放花。',purpose:'正方说好看，反方说占地方，没分出胜负。你带一枝来，算帮正方举证。',thanks:'证据收到。反方看了一眼，没再说话。',back:'你的花还在桌上。反方至今没有提出新的质询。'},
  creative:{invite:'我们做本子和书签，样品摆了一排。',purpose:'想照着真花画一版新的。照片上看不出叶子是怎么拐弯的。',thanks:'我先把它的轮廓描下来。花放这儿，描完也不拿走。',back:'你那枝还在样品旁边，轮廓我已经描好了。'},
  law:{invite:'问你一个问题：你种的花，送给社团以后算谁的？',purpose:'送出去就归我们了，这叫赠与。不过我们保证好好养。',thanks:'赠与成立，谢谢。保管义务从现在开始，由我们负责。',back:'你的花我们保管得很好，水是满的。'},
  qipao:{invite:'旗袍上的盘扣，好些就是照着花骨朵盘出来的。',purpose:'我们带了几枚盘扣样子，想有一枝真花放旁边，让人对着看。',thanks:'放在盘扣旁边了。你看这枚，是不是就像它没开的时候。',back:'你的花还在盘扣旁边，一枚扣子对着一朵花。'},
  bamboo:{invite:'这只花篮我编了两个晚上，收口还是有点松。',purpose:'篮子空着看不出好坏。放了花还不散，才算编成了。',thanks:'没散。收口那里我再紧两道，就算成了。',back:'你的花还在篮子里。收口我紧过了，这回是真编成了。'},
  oratory:{invite:'上台最难的是手没地方放，眼睛没地方看。',purpose:'我们想在桌上摆枝花。练开场的人对着它讲，比对着空气强。',thanks:'好。下一个练开场白的，第一句就对着它说。',back:'你的花还在桌上。今天它是听众。'},
  speech:{invite:'我们练英语演讲，开场常用一招：手里拿一样东西。',purpose:'拿过杯子，拿过书，今天想换一枝花。讲它是谁种的、从哪儿来。',thanks:'有了。今天的开场白就从它讲起。',back:'你的花还在桌角。开场那一句，我们还是从它讲起。'},
  taekwondo:{invite:'我们桌上只有护具和踢靶，新同学都不敢靠近。',purpose:'其实我们收腿很轻。放一枝花在靶子旁边，踢完它不晃，就是证明。',thanks:'放稳了。你看着——……没晃吧。',back:'你的花还在靶子旁边，一片花瓣也没掉。'},
  default:{invite:'招新桌上还空着一个花瓶。',purpose:'买来的也行，不过我们想放一枝同学自己种的。实践园的就很好。',thanks:'摆好了，谢谢。路过的人一眼就能看到。',back:'你送的花还在瓶里，水是满的。'},
};
const story=(preset:string):Talk=>stories[preset]??stories.default;
const speaker='值班同学';
export const clubGardenThanks=(preset:string):StoryLine[]=>[{speaker,text:story(preset).thanks}];
export const clubGardenConversation=(preset:string,given:boolean):StoryLine[]=>{const s=story(preset);return given?[{speaker,text:s.back}]:[{speaker,text:s.invite},{speaker,text:s.purpose}];};
