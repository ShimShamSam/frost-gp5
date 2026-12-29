#ifndef FROST_EQ_VIEW_H
#define FROST_EQ_VIEW_H
#include "effects/common/eq_section.h"

/* Response power thresholds for the 160 x 80 screen. */
static const float eq_view_power[80]={
    1.258925412e+02f,1.113872400e+02f,9.855323535e+01f,8.719796088e+01f,7.715103776e+01f,
    6.826171813e+01f,6.039662327e+01f,5.343774230e+01f,4.728066152e+01f,4.183299776e+01f,
    3.701301220e+01f,3.274838394e+01f,2.897512488e+01f,2.563661961e+01f,2.268277592e+01f,
    2.006927323e+01f,1.775689753e+01f,1.571095308e+01f,1.390074174e+01f,1.229910241e+01f,
    1.088200349e+01f,9.628182282e+00f,8.518825983e+00f,7.537289386e+00f,6.668845145e+00f,
    5.900462790e+00f,5.220613222e+00f,4.619095719e+00f,4.086884884e+00f,3.615995223e+00f,
    3.199361329e+00f,2.830731868e+00f,2.504575784e+00f,2.215999307e+00f,1.960672526e+00f,
    1.734764421e+00f,1.534885380e+00f,1.358036343e+00f,1.201563799e+00f,1.063119976e+00f,
    9.406276082e-01f,8.322487749e-01f,7.363573186e-01f,6.515144473e-01f,5.764471465e-01f,
    5.100290777e-01f,4.512636790e-01f,3.992692121e-01f,3.532655322e-01f,3.125623827e-01f,
    2.765490379e-01f,2.446851400e-01f,2.164925909e-01f,1.915483790e-01f,1.694782317e-01f,
    1.499510003e-01f,1.326736906e-01f,1.173870674e-01f,1.038617644e-01f,9.189484281e-02f,
    8.130674635e-02f,7.193860722e-02f,6.364986229e-02f,5.631614408e-02f,4.982741471e-02f,
    4.408631480e-02f,3.900670272e-02f,3.451236204e-02f,3.053585795e-02f,2.701752547e-02f,
    2.390457422e-02f,2.115029629e-02f,1.871336544e-02f,1.655721704e-02f,1.464949942e-02f,
    1.296158845e-02f,1.146815808e-02f,1.014680032e-02f,8.977689005e-03f,7.943282347e-03f,
};

typedef struct {float g,k,m0,m1,m2;} FrostEqViewBand;

/* exp(x) for |x| <= 3.46, used only when preparing bands. Range reduction
 * keeps the polynomial's argument below 0.87 in magnitude. */
static float eq_view_gain(float x)
{
    x*=0.25f;
    float v=1.0f+x*(1.0f+x*(0.5f+x*(0.16666667f+x*(0.04166667f+x*0.00833333f))));
    v*=v;
    return v*v;
}

static float eq_view_warp(float hz)
{
    const float x=hz*(3.14159265f/48000.0f),y=1.57079633f-x;
    const float x2=x*x,y2=y*y;
    const float sin_x=x*(1.0f+x2*(-0.16666667f+x2*(0.008333333f+x2*(-0.0001984127f+x2*0.000002755732f))));
    const float sin_y=y*(1.0f+y2*(-0.16666667f+y2*(0.008333333f+y2*(-0.0001984127f+y2*0.000002755732f))));
    return sin_x/sin_y;
}

static FrostEqViewBand eq_view_band(float g,float k,float gain,unsigned shape)
{
    const float root=eq_view_gain(gain*0.00287823137f),A=root*root,K=A*A;
    FrostEqViewBand band={g,k,1.0f,0.0f,0.0f};
    if(shape==0u){
        band.k/=A;band.m1=band.k*(K-1.0f);
    }else if(shape==1u){
        band.g/=root;band.m1=k*(A-1.0f);band.m2=K-1.0f;
    }else{
        band.g*=root;band.m0=K;band.m1=k*(1.0f-A)*A;band.m2=1.0f-K;
    }
    return band;
}

static float eq_view_band_power(const FrostEqViewBand *b,float w)
{
    const float gg=b->g*b->g,real=gg-w*w,imag=b->g*w*b->k;
    const float nr=b->m0*real+b->m2*gg,ni=b->m0*imag+b->m1*b->g*w;
    return (nr*nr+ni*ni)/(real*real+imag*imag);
}

/* Compare the squared magnitudes of the numerator and denominator at
 * z = j*tan(pi*f/fs). Omit 0 dB sections before sampling the curve. */
static unsigned eq_view_y(const FrostEqViewBand *bands,unsigned count,float level,float w)
{
    float power=level;
    for(unsigned i=0;i<count;++i)power*=eq_view_band_power(bands+i,w);
    unsigned low=0,high=79;
    while(high-low>1u){
        unsigned mid=(low+high)/2u;
        if(power>eq_view_power[mid])high=mid;else low=mid;
    }
    return power-eq_view_power[high]<eq_view_power[low]-power?high:low;
}


static int eq_view_x(float hz,float first_hz,float last_hz)
{
    return 8+(int)((hz-first_hz)*143.0f/(last_hz-first_hz)+0.5f);
}

static int eq_view_plot_y(const FrostEqViewBand *bands,unsigned count,float level,unsigned range,float hz)
{
    const int row=(int)eq_view_y(bands,count,level,eq_view_warp(hz));
    const int y=40+(row-40)*21*28/((int)range*40);
    return y<12?12:y>68?68:y;
}

static void eq_view_draw(const FrostEqViewBand *bands,unsigned count,float level,
                         unsigned range,float first_hz,float last_hz,float hz,
                         const Parameter *p,int value,const char *message)
{
    static const struct {unsigned hz;const char *label;} ticks[]={
        {2000,"2K"},{4000,"4K"},{5000,"5K"},{6000,"6K"},{8000,"8K"},
        {10000,"10K"},{15000,"15K"},{20000,"20K"},
    };
    const unsigned spacing=last_hz<12000.0f?2000u:5000u;
    const float hz_per_column=(last_hz-first_hz)/79.0f;
    int previous=40,previous_x=8,label_end=0;
    char shown[24];
    for(unsigned i=0;i<sizeof ticks/sizeof ticks[0];++i){
        const float tick_hz=(float)ticks[i].hz;
        if(ticks[i].hz%spacing || tick_hz<first_hz || tick_hz>last_hz)continue;
        const int x=eq_view_x(tick_hz,first_hz,last_hz);
        const int width=(int)length(ticks[i].label)*6;
        int left=x-width/2;
        if(left<3)left=3;else if(left+width>157)left=157-width;
        line(x,12,x,69,COLOR(31,51,74));
        if(left>=label_end){
            text(left,73,ticks[i].label,MUTED);
            label_end=left+width+3;
        }
    }
    line(8,40,151,40,WIRE);
    for(unsigned i=0;i<80u;++i){
        const float frequency=first_hz+i*hz_per_column;
        const int x=8+(int)((i*143u+39u)/79u);
        const int y=eq_view_plot_y(bands,count,level,range,frequency);
        if(i)line(previous_x,previous,x,y,FOCUS);
        previous_x=x;previous=y;
    }
    if(hz){
        const int x=eq_view_x(hz,first_hz,last_hz);
        const int y=eq_view_plot_y(bands,count,level,range,hz);
        rect(x-1,y-1,3,3,INK);
    }
    formatted(shown,p,value);
    text(4,3,p->name,INK);text(156-(int)length(shown)*6,3,shown,INK);
    if(message){rect(0,12,(int)length(message)*6+5,11,BG);text(3,14,message,LIST_ALERT);}
}

static int eq_view_render(unsigned type,unsigned slot,unsigned control,const Parameter *desc,const char *message)
{
    FrostEqViewBand bands[9];
    unsigned total=0,active=0,range=21;
    float level=1.0f,hz=0.0f,first_hz=20.0f,last_hz=22000.0f;
    const unsigned peq=frost_peq_count(type);
    const unsigned dedicated=type==FROST_LH_SHELF;
    if(peq || dedicated){
        const unsigned shelves=peq?(unsigned)editor_integer(&editor,slot,0):0;
        if(peq && !control)return 0;
        for(unsigned i=0;i<(peq?peq:2u);++i){
            const unsigned base=3u*i;
            const int shape_control=editor_integer(&editor,slot,base+1u);
            const int gain=editor_integer(&editor,slot,base+(peq?3u:2u));
            const unsigned frequency=(unsigned)editor_integer(&editor,slot,base+(peq?2u:0u));
            if((control-(peq?1u:0u))/3u==i)hz=(float)frequency;
            if(!gain || (dedicated && !shape_control))continue;
            const unsigned shape=dedicated?1u+i:frost_peq_band_is_shelf(shelves,i,peq)?(shape_control==1?2u:1u):0u;
            float damping=shape?1.41421356f:100.0f/(float)(shape_control<25?71:shape_control);
            if(dedicated)damping=frost_eq_shelf_damping(eq_view_gain((float)gain*0.00575646273f),(float)shape_control*0.1f);
            bands[active++]=eq_view_band(eq_view_warp((float)frequency),damping,(float)gain,shape);
        }
    }else{
        static const struct {unsigned type,level,count,range; const float bands[9][3];} graphics[]={
            {FROST_EQ,3,3,36,{{125.0f,2.2222222222e+00f,0.0f},{1000.0f,2.2222222222e+00f,0.0f},{8000.0f,2.2222222222e+00f,0.0f}}},
            {FROST_GE9,9,9,48,{{62.5f,9.7027615572e-01f,0.0f},{125.0f,9.7031096392e-01f,0.0f},{250.0f,9.7045021540e-01f,0.0f},{500.0f,9.7100752056e-01f,0.0f},{1000.0f,9.7324153891e-01f,0.0f},{2000.0f,9.8225505197e-01f,0.0f},{4000.0f,1.0195930031e+00f,0.0f},{8000.0f,1.1928418889e+00f,0.0f},{16000.0f,1.4142135624e+00f,2.0f}}},
            {FROST_GE5,0,5,36,{{80.0f,2.0000000000e+00f,0.0f},{240.0f,2.0000000000e+00f,0.0f},{750.0f,2.0000000000e+00f,0.0f},{2200.0f,2.0000000000e+00f,0.0f},{6600.0f,2.0000000000e+00f,0.0f}}},
            {FROST_GE7,0,7,42,{{100.0f,9.7029425575e-01f,0.0f},{200.0f,9.7038337096e-01f,0.0f},{400.0f,9.7073995432e-01f,0.0f},{800.0f,9.7216825086e-01f,0.0f},{1600.0f,9.7791302293e-01f,0.0f},{3200.0f,1.0014090408e+00f,0.0f},{6400.0f,1.1044785324e+00f,0.0f}}},

        };
        for(unsigned j=0;j<sizeof graphics/sizeof graphics[0];++j)if(graphics[j].type==type){
            const unsigned level_i=graphics[j].level;total=graphics[j].count;range=graphics[j].range;
            /* Keep some room around the outermost fixed bands. */
            first_hz=graphics[j].bands[0][0]/1.25f;
            last_hz=graphics[j].bands[total-1u][0]*1.25f;
            level=eq_view_gain(0.0230258509f*(float)editor_integer(&editor,slot,level_i));
            for(unsigned i=0;i<total;++i){
                const unsigned index=i+(i>=level_i);
                const int gain=editor_integer(&editor,slot,index);
                const float *b=graphics[j].bands[i];
                if(control==index)hz=b[0];
                if(gain)bands[active++]=eq_view_band(eq_view_warp(b[0]),b[1],(float)gain,(unsigned)b[2]);
            }
            break;
        }
        if(!total)return 0;
    }
    int value=editor_integer(&editor,slot,control);
    if(peq)value=frost_peq_control_value((unsigned)editor_integer(&editor,slot,0),control,value,peq);
    eq_view_draw(bands,active,level,range,first_hz,last_hz,hz,desc,value,message);return 1;
}

static int global_eq_view_render(unsigned row,const char *message)
{
    unsigned band,field,active=0;
    if(!global_eq_control(row,&band,&field))return 0;
    FrostEqViewBand bands[3];
    for(unsigned i=0;i<3u;++i){
        const FrostGlobalEqBand b=globals.eq[i];
        if(b.gain_ddb)bands[active++]=eq_view_band(eq_view_warp((float)b.hz),100.0f/(float)b.q,(float)b.gain_ddb,b.shape);
    }
    const Parameter desc=global_eq_parameter(band,field);
    eq_view_draw(bands,active,1.0f,21u,20.0f,22000.0f,(float)globals.eq[band].hz,&desc,global_eq_value(band,field),message);
    return 1;
}
#endif
