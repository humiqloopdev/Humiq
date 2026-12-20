import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { ContactDto } from './dto/contact.dto';
import { ContactService } from './contact.service';

/** Public contact form: anyone can send a message, with no sign-in needed. */
@Controller('contact')
export class ContactController {
  constructor(private contact: ContactService) {}

  @Public()
  @Post()
  @HttpCode(200)
  send(@Body() body: ContactDto) {
    return this.contact.send(body);
  }
}
