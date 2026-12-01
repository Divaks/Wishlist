import { Transform } from "class-transformer";
import {
  IsEmail,
  IsString,
  MinLength,
  MaxLength,
  IsByteLength,
} from "class-validator";

export class CreateUserDto {
  @IsEmail({}, { message: "Enter a valid email address." })
  @MaxLength(255, {
    message: "Use 255 characters or fewer for your email address.",
  })
  email: string;

  @IsString({ message: "Enter a password." })
  @MinLength(8, { message: "Use at least 8 characters for your password." })
  @IsByteLength(0, 72, {
    message: "Use a password of 72 UTF-8 bytes or fewer.",
  })
  password: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  )
  @IsString({ message: "Enter your name." })
  @MinLength(1, { message: "Enter your name." })
  @MaxLength(100, { message: "Use 100 characters or fewer for your name." })
  name: string;
}
