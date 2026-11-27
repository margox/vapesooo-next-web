'use client'

import { Swiper, SwiperSlide } from 'swiper/react'
import { FreeMode, Navigation, Pagination, Autoplay } from 'swiper/modules'
import type { HomeProductSliderItem } from '@/types/products'
import Image from 'next/image'
import { stagbarCatalogUrl } from '@/lib/stagbar-links'

import 'swiper/css'
import 'swiper/css/free-mode'
import 'swiper/css/navigation'
import 'swiper/css/pagination'

import './hero-slider.css'

type SliderProps = {
  images: HomeProductSliderItem[]
}

const modules = [FreeMode, Navigation, Pagination, Autoplay]

const HeroSlider = ({ images }: SliderProps) => {
  return (
    <Swiper
      spaceBetween={10}
      modules={modules}
      className="w-full hero-slider"
      pagination={{
        clickable: true,
      }}
      autoplay={{
        delay: 5000,
        disableOnInteraction: false,
      }}>
      {images.map((image, index) => {
        const isStagbar = image.path.toLowerCase().includes('stagbar')
        // 轮播图指向官方产品目录（而不是首页），锚文本与落地页保持一致
        const href = isStagbar ? stagbarCatalogUrl() : image.path
        return (
        <SwiperSlide key={image.image + index}>
          <a
            href={href}
            target={isStagbar ? '_blank' : undefined}
            rel={isStagbar ? 'noopener noreferrer' : undefined}
            className="relative block aspect-[1920/700] w-full overflow-hidden bg-slate-50">
            {!!image.image && (
              <Image
                src={image.image + '?imageMogr2/thumbnail/1920x'}
                className="absolute inset-0 h-full w-full object-cover"
                alt={`${image.path.split('/').filter(Boolean).pop() || 'Vapesooo'} vape products`}
                fill
                sizes="100vw"
                priority={index === 0}
                fetchPriority={index === 0 ? 'high' : undefined}
                decoding={index === 0 ? 'sync' : 'async'}
                unoptimized
              />
            )}
          </a>
        </SwiperSlide>
        )
      })}
    </Swiper>
  )
}

export default HeroSlider
